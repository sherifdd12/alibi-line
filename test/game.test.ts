import { describe, expect, it } from "vitest";
import { CASES, caseById, caseForDate } from "../src/cases";
import { MarkerFilter, type ChatMessage } from "../src/llm";
import { SERGEANT } from "../src/prompts";
import { explicitConnect, matchClues, routeDigit, routeSpeech, score } from "../src/router";
import { CallSession, type Outgoing } from "../src/session";
import { MemoryStore, dayNumber, mergeBoard } from "../src/store";
import { conversationRelayTwiml, relayTicket, twilioSignature, validRelayTicket, validTwilioRequest } from "../src/twilio";

const violin = caseById("violin")!;

describe("cases", () => {
  it("are internally consistent", () => {
    for (const c of CASES) {
      const ids = c.suspects.map((s) => s.id);
      expect(ids).toContain(c.culprit);
      expect(new Set(c.suspects.map((s) => s.digit)).size).toBe(c.suspects.length);
      const voices = [SERGEANT.voice, ...c.suspects.map((s) => s.voice)];
      expect(new Set(voices).size).toBe(voices.length);
      for (const s of c.suspects) expect(s.pickup.trim().length).toBeGreaterThan(5);
      const culprit = c.suspects.find((s) => s.id === c.culprit)!;
      expect(culprit.crackWhen && culprit.crackLine).toBeTruthy();
      expect(culprit.secret).toBeUndefined();
      for (const s of c.suspects.filter((s) => s.id !== c.culprit)) expect(s.secret).toBeTruthy();
      expect(c.clues.length).toBeGreaterThan(0);
      expect(c.briefing.split(" ").length).toBeLessThan(110);
    }
  });
  it("rotate daily", () => {
    const a = caseForDate(new Date("2027-01-01T12:00:00Z"));
    const b = caseForDate(new Date("2027-01-02T12:00:00Z"));
    expect(a.id).not.toBe(b.id);
  });
});

describe("router", () => {
  it("routes digits", () => {
    expect(routeDigit(violin, "2")).toMatchObject({ kind: "connect", suspect: { id: "leo" } });
    expect(routeDigit(violin, "0").kind).toBe("desk");
  });
  it("connects by name from the desk", () => {
    expect(routeSpeech(violin, "Put me through to the bartender please", null)).toMatchObject({ kind: "connect", suspect: { id: "leo" } });
  });
  it("does not switch line when a suspect is merely mentioned", () => {
    expect(routeSpeech(violin, "Ruth says the phones were dead, so where were you really?", "felix").kind).toBe("talk");
  });
  it("switches line on an explicit short request", () => {
    expect(routeSpeech(violin, "Let me talk to Ruth", "felix")).toMatchObject({ kind: "connect", suspect: { id: "ruth" } });
  });
  it("hears a misrecognised 'I accused X' addressed to the sergeant as an accusation", () => {
    expect(routeSpeech(violin, "Sergeant, I accused Ruth.", null)).toMatchObject({ kind: "accuse", suspect: { id: "ruth" } });
  });
  it("tells a request to be put through from a mere mention", () => {
    expect(explicitConnect("Let me talk to Owen")).toBe(true);
    expect(explicitConnect("Owen heard the safe beeps at one oh five")).toBe(false);
  });
  it("recognises an accusation at the desk", () => {
    const i = routeSpeech(violin, "It was Felix, the lobby phones were dead so he lied", null);
    expect(i).toMatchObject({ kind: "accuse", suspect: { id: "felix" } });
    expect(routeSpeech(violin, "I accuse Felix", null)).toMatchObject({ kind: "accuse", suspect: { id: "felix" } });
    expect(routeSpeech(violin, "Felix did it because the phones were dead", null)).toMatchObject({ kind: "accuse", suspect: { id: "felix" } });
  });
  it("does not treat questions at the desk as accusations", () => {
    for (const q of [
      "is Felix lying?",
      "Sergeant, is Felix lying",
      "who stole the violin?",
      "who stole the violin from Ruth",
      "what did Leo take",
      "did Felix take it",
      "was Ruth lying?",
      "Felix stole it?",
    ]) {
      expect(routeSpeech(violin, q, null).kind).toBe("talk");
    }
    expect(routeSpeech(violin, "Can I talk to Leo?", null)).toMatchObject({ kind: "connect", suspect: { id: "leo" } });
  });
  it("matches clues", () => {
    expect(matchClues(violin, "the phones were dead because of the storm").map((c) => c.id)).toEqual(["phones"]);
    expect(matchClues(violin, "Leo saw a grey coat and a silver car").map((c) => c.id)).toEqual(["coat"]);
    expect(matchClues(violin, "he is on the staff")).toEqual([]);
    expect(matchClues(violin, "he drives a car")).toEqual([]);
    expect(matchClues(violin, "he just seems shifty")).toEqual([]);
    const leo = violin.suspects.find((s) => s.id === "leo")!;
    expect(leo.knows.some((k) => /ruth/i.test(k) && /nine fifteen/i.test(k))).toBe(true);
  });
  it("scores", () => {
    expect(score({ correct: false, cluesMatched: 2, questions: 3, seconds: 60, cracked: true })).toBe(0);
    const fast = score({ correct: true, cluesMatched: 1, questions: 4, seconds: 100, cracked: false });
    const slow = score({ correct: true, cluesMatched: 1, questions: 20, seconds: 600, cracked: false });
    expect(fast).toBeGreaterThan(slow);
  });
});

describe("marker filter", () => {
  it("strips markers split across chunks", () => {
    const f = new MarkerFilter();
    const out = ["Fine. It's in my trunk. [", "[CRAC", "KED]", "]"].map((c) => f.push(c)).join("") + f.end();
    expect(out).toBe("Fine. It's in my trunk. ");
    expect(f.markers).toEqual(["CRACKED"]);
  });
  it("keeps single brackets", () => {
    const f = new MarkerFilter();
    expect(f.push("a [b] c") + f.end()).toBe("a [b] c");
  });
});

describe("twilio", () => {
  it("validates signatures", async () => {
    const params = { CallSid: "CA1", From: "+15550001111" };
    const sig = await twilioSignature("token", "https://x.dev/voice", params);
    expect(await validTwilioRequest("token", "https://x.dev/voice", params, sig)).toBe(true);
    expect(await validTwilioRequest("token", "https://x.dev/voice", { ...params, From: "+1" }, sig)).toBe(false);
  });
  it("builds TwiML with escaping", () => {
    const x = conversationRelayTwiml({ wsUrl: "wss://a/relay", greeting: `Tonight's "case" & more`, voice: "v", caseId: "violin" });
    expect(x).toContain("Tonight&apos;s &quot;case&quot; &amp; more");
    expect(x).toContain('<Parameter name="caseId" value="violin"/>');
  });
  it("signs and validates short-lived relay HMAC tickets", async () => {
    const now = 1_800_000_000_000;
    const t = await relayTicket("secret", now + 60_000);
    expect(await validRelayTicket("secret", t, now)).toBe(true);
    expect(await validRelayTicket("secret", t, now + 61_000)).toBe(false); // expired
    expect(await validRelayTicket("other", t, now)).toBe(false); // wrong secret
    expect(await validRelayTicket("secret", t + "x", now)).toBe(false); // tampered
    expect(await validRelayTicket("secret", null, now)).toBe(false);
  });
});

describe("rate limit", () => {
  it("enforces 5 tokens per 10-minute window", async () => {
    const store = new MemoryStore();
    const t0 = 1_800_000_000_000;
    for (let i = 0; i < 5; i++) {
      expect(await store.allowRate("tok:1.2.3.4", 5, 600, t0)).toBe(true);
    }
    expect(await store.allowRate("tok:1.2.3.4", 5, 600, t0 + 1000)).toBe(false);
    expect(await store.allowRate("tok:1.2.3.4", 5, 600, t0 + 600_000)).toBe(true);
  });
});

describe("leaderboard", () => {
  it("keeps one best entry per caller", () => {
    let b = mergeBoard([], { id: "a", name: "A", points: 500, seconds: 100, questions: 5 });
    b = mergeBoard(b, { id: "a", name: "A", points: 400, seconds: 50, questions: 5 });
    b = mergeBoard(b, { id: "b", name: "B", points: 900, seconds: 50, questions: 5 });
    expect(b.map((e) => [e.id, e.points])).toEqual([["b", 900], ["a", 500]]);
  });
});

// ---------------------------------------------------------------- full call

function fakeLlm(script: (msgs: ChatMessage[]) => string) {
  return async function* (msgs: ChatMessage[]) {
    const text = script(msgs);
    for (const w of text.split(/(?<= )/)) yield w;
  };
}

describe("call session", () => {
  it("plays a full winning call", async () => {
    const out: Outgoing[] = [];
    const store = new MemoryStore();
    let t = new Date("2027-01-05T20:00:00Z");
    const s = new CallSession({
      send: (m) => out.push(m),
      store,
      case: violin,
      salt: "s",
      now: () => t,
      llm: fakeLlm((msgs) => {
        const sys = msgs[0]!.content;
        const last = msgs[msgs.length - 1]!.content.toLowerCase();
        if (sys.startsWith("You are Felix") && last.includes("phones were dead")) {
          return "All right! The phones were dead. I took it. [[CRACKED]]";
        }
        if (sys.startsWith("You are Ruth")) return "Darling, the lobby phones were dead all night. ";
        return "Felix Arden speaking. How may I help? ";
      }),
    });
    await s.handle({ type: "setup", from: "+15551234567", callSid: "CA1" });
    await s.handle({ type: "dtmf", digit: "1" });
    expect(s.state.line).toBe("ruth");
    await s.handle({ type: "prompt", voicePrompt: "Did you call anyone on your break?", last: true });
    await s.handle({ type: "dtmf", digit: "3" });
    expect(s.state.line).toBe("felix");
    await s.handle({ type: "prompt", voicePrompt: "The lobby phones were dead, Felix.", last: true });
    expect(s.state.cracked).toEqual(["felix"]);
    // No spoken marker ever reaches Twilio.
    expect(out.some((m) => m.type === "text" && m.token.includes("[["))).toBe(false);
    // Voice switches happened.
    expect(out.filter((m) => m.type === "language").length).toBeGreaterThanOrEqual(3);

    await s.handle({ type: "dtmf", digit: "0" });
    t = new Date(t.getTime() + 180_000);
    await s.handle({ type: "prompt", voicePrompt: "It was Felix.", last: true });
    expect(s.state.solved).toBe(true); // cracked culprit counts as evidence
    // The verdict cannot be cut off, and the tail of a split accusation is not answered over it.
    expect(out.at(-1)).toMatchObject({ type: "text", interruptible: false, token: expect.stringContaining("That's our crook") });
    const n = out.length;
    await s.handle({ type: "prompt", voicePrompt: "because the phones were dead", last: true });
    expect(out.length).toBe(n);
    const board = await store.board(dayNumber(t));
    expect(board).toHaveLength(1);
    expect(board[0]!.name).toBe("Detective ••67");
  });

  it("asks for evidence, then rejects a wrong suspect twice", async () => {
    const out: Outgoing[] = [];
    const s = new CallSession({ send: (m) => out.push(m), store: new MemoryStore(), case: violin, salt: "s", llm: fakeLlm(() => "Hm. ") });
    await s.handle({ type: "setup", from: "+15550000000" });
    await s.handle({ type: "prompt", voicePrompt: "I think it was Leo", last: true });
    expect(out.at(-1)).toMatchObject({ type: "text", token: expect.stringContaining("What gave them away") });
    await s.handle({ type: "prompt", voicePrompt: "he left the bar and lied about the phone", last: true });
    expect(s.state.strikes).toBe(1);
    await s.handle({ type: "prompt", voicePrompt: "It was Ruth because the phones were dead", last: true });
    expect(s.state.strikes).toBe(2);
    expect(out.at(-1)).toMatchObject({ token: expect.stringContaining("It was Felix Arden") });
  });

  it("does not loop when the follow-up reason has no evidence", async () => {
    const out: Outgoing[] = [];
    const s = new CallSession({ send: (m) => out.push(m), store: new MemoryStore(), case: violin, salt: "s", llm: fakeLlm(() => "Hm. ") });
    await s.handle({ type: "setup", from: "+15550000000" });
    await s.handle({ type: "prompt", voicePrompt: "It was Ruth", last: true });
    await s.handle({ type: "prompt", voicePrompt: "she smoked", last: true });
    expect(s.state.strikes).toBe(1); // wrong person, judged on the follow-up
    await s.handle({ type: "prompt", voicePrompt: "It was Felix", last: true });
    await s.handle({ type: "prompt", voicePrompt: "he seemed nervous", last: true });
    expect(s.state.solved).toBe(false);
    expect(out.at(-1)).toMatchObject({ token: expect.stringContaining("can't book Felix") });
  });

  it("uses pre-written pickup line without an LLM call and survives an LLM failure", async () => {
    const out: Outgoing[] = [];
    let llmCalls = 0;
    const s = new CallSession({
      send: (m) => out.push(m),
      store: new MemoryStore(),
      case: violin,
      salt: "s",
      llm: async function* () {
        llmCalls++;
        throw new Error("boom");
      },
    });
    await s.handle({ type: "setup" });
    await s.handle({ type: "dtmf", digit: "2" });
    expect(llmCalls).toBe(0);
    expect(out.at(-1)).toMatchObject({ type: "text", last: true, token: violin.suspects[1]!.pickup });
    await s.handle({ type: "prompt", voicePrompt: "Where were you at nine fifteen?", last: true });
    expect(llmCalls).toBe(1);
    expect(out.at(-1)).toMatchObject({ type: "text", last: true, token: expect.stringContaining("crackled") });
  });

  it("ends the call automatically after max call length (10 min)", async () => {
    const out: Outgoing[] = [];
    const scheduled: { ms: number; fn: () => void }[] = [];
    const s = new CallSession({
      send: (m) => out.push(m),
      store: new MemoryStore(),
      case: violin,
      salt: "s",
      llm: fakeLlm(() => "Hm. "),
      later: (ms, fn) => scheduled.push({ ms, fn }),
    });
    await s.handle({ type: "setup", from: "+15550001111" });
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]!.ms).toBe(10 * 60_000);
    scheduled[0]!.fn();
    expect(out.some((m) => m.type === "text" && m.token.includes("Ten minutes"))).toBe(true);
    expect(scheduled).toHaveLength(2);
    scheduled[1]!.fn();
    expect(out.at(-1)).toMatchObject({ type: "end", handoffData: expect.stringContaining("timeout") });
  });

  it("does not greet returning callers as the new detective", () => {
    const fresh = CallSession.firstGreeting(violin, null);
    expect(fresh).toContain("new detective");
    const back = CallSession.firstGreeting(violin, { solvedToday: false, streak: 0 });
    expect(back).toContain("Welcome back, detective");
    expect(back).not.toContain("new detective");
    const streak = CallSession.firstGreeting(violin, { solvedToday: false, streak: 4 });
    expect(streak).toContain("4 cases in a row");
    expect(streak).not.toContain("new detective");
    const today = CallSession.firstGreeting(violin, { solvedToday: true, streak: 2 });
    expect(today).toContain("already closed today's case");
    expect(today).not.toContain("new detective");
  });
});

describe("split accusations", () => {
  const radio = caseById("radio")!;
  const culprit = radio.suspects.find((x) => x.id === radio.culprit)!;
  it("ignores a bare 'Sergeant,' fragment and books the suspect named after held evidence", async () => {
    const out: Outgoing[] = [];
    let calls = 0;
    const s = new CallSession({ send: (m) => out.push(m), store: new MemoryStore(), case: radio, salt: "s", llm: async function* () { calls++; yield "Mm. "; } });
    await s.handle({ type: "setup", from: "+15551234567", callSid: "CA2" });
    await s.handle({ type: "prompt", voicePrompt: "Sergeant,", last: true });
    expect(out.filter((m) => m.type === "text")).toHaveLength(0);
    await s.handle({ type: "prompt", voicePrompt: "Owen heard the safe beeps at 01:05 when only Carl was in the control room.", last: true });
    expect(s.state.line).toBe(null);
    const ask = out.filter((m) => m.type === "text").pop() as { token: string };
    expect(ask.token).toContain("Who are you booking");
    await s.handle({ type: "prompt", voicePrompt: `${culprit.name}.`, last: true });
    const verdict = out.filter((m) => m.type === "text").pop() as { token: string };
    expect(verdict.token).toContain("That's our crook");
    expect(calls).toBe(0);
  });
  it("does not spend a model call on the suspect's own name as a fragment", async () => {
    let calls = 0;
    const s = new CallSession({ send: () => {}, store: new MemoryStore(), case: radio, salt: "s", llm: async function* () { calls++; yield "Mm. "; } });
    await s.handle({ type: "setup", from: "+15551234567", callSid: "CA3" });
    await s.handle({ type: "dtmf", digit: "2" });
    await s.handle({ type: "prompt", voicePrompt: "Owen.", last: true });
    expect(calls).toBe(0);
    await s.handle({ type: "prompt", voicePrompt: "What did you hear downstairs?", last: true });
    expect(calls).toBe(1);
    await s.handle({ type: "prompt", voicePrompt: "Sergeant.", last: true });
    expect(s.state.line).toBe(null);
  });
});
