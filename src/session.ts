// One phone call = one CallSession. Transport-agnostic: it receives parsed
// ConversationRelay messages and emits outgoing ones through `send`.
import type { Case, Suspect } from "./cases";
import { type ChatMessage, type ChatStream, MarkerFilter } from "./llm";
import { SERGEANT, greeting, sergeantPrompt, suspectPrompt } from "./prompts";
import { explicitConnect, matchClues, rankTitle, routeDigit, routeSpeech, score, type Intent } from "./router";
import { type Store, dayNumber, hashCaller, maskName, mergeBoard } from "./store";

export type Outgoing =
  | { type: "text"; token: string; last: boolean; interruptible?: boolean; preemptible?: boolean }
  | { type: "language"; ttsLanguage: string; ttsProvider?: string; voice: string }
  | { type: "end"; handoffData?: string };

export interface SessionDeps {
  send: (m: Outgoing) => void;
  llm: ChatStream;
  store: Store;
  case: Case;
  salt: string;
  now?: () => Date;
  ttsLanguage?: string;
  ttsProvider?: string;
  /** Called with a short line for logs. */
  log?: (s: string) => void;
  /** Schedules work after a delay (end of call after goodbye or max call length). */
  later?: (ms: number, fn: () => void) => void;
  /** Maximum call duration in ms before the app ends the call (default 10 minutes). */
  maxCallMs?: number;
}

const MAX_HISTORY = 16;
const DEFAULT_MAX_CALL_MS = 10 * 60_000;
const FALLBACK = "Sorry, the line crackled there. Say that again?";

export class CallSession {
  private c: Case;
  private line: string | null = null; // suspect id or null = sergeant
  private voice = "";
  private histories = new Map<string, ChatMessage[]>();
  private cracked = new Set<string>();
  private pendingAccuse: Suspect | null = null;
  private strikes = 0;
  /** Caller input before this time (ms) is ignored: the verdict is still being read out. */
  private quietUntil = 0;
  private questions = 0;
  private startedAt: Date;
  private caller = { id: "anon", name: "Detective Anonymous" };
  private solved = false;
  private abort: AbortController | null = null;
  private turn = 0;
  private now: () => Date;
  private maxCallMs: number;
  private ended = false;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private d: SessionDeps) {
    this.c = d.case;
    this.now = d.now ?? (() => new Date());
    this.startedAt = this.now();
    this.maxCallMs = d.maxCallMs ?? DEFAULT_MAX_CALL_MS;
  }

  /** Text Twilio should speak first (TwiML welcomeGreeting), for a caller we know nothing about yet. */
  static firstGreeting(c: Case): string {
    return greeting(c, null);
  }

  async handle(raw: string | Record<string, unknown>): Promise<void> {
    const m = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, any>;
    switch (m.type) {
      case "setup":
        return this.onSetup(m);
      case "prompt":
        if (m.last === false) return;
        return this.onSpeech(String(m.voicePrompt ?? ""));
      case "dtmf":
        return this.onDigit(String(m.digit ?? ""));
      case "interrupt":
        return this.onInterrupt(String(m.utteranceUntilInterrupt ?? ""));
      case "error":
        this.d.log?.(`relay error: ${m.description}`);
        return;
      default:
        return;
    }
  }

  // ---------------------------------------------------------------- events

  private async onSetup(m: Record<string, any>) {
    const from = String(m.from ?? "");
    if (from) {
      this.caller = { id: await hashCaller(from, this.d.salt), name: maskName(from) };
    }
    this.d.log?.(`call ${m.callSid ?? "?"} case=${this.c.id}`);
    this.armMaxCallTimer();
    this.setVoice(SERGEANT.voice);
    // The TwiML welcomeGreeting already played the briefing. Greet returning players.
    const p = await this.d.store.getCaller(this.caller.id);
    const today = dayNumber(this.now());
    if (p && p.lastSolvedDay === today) {
      this.say("Heads up, detective: you already closed this one today. Your best score stands, but you can play it again for fun.");
    } else if (p && p.streak > 1 && p.lastSolvedDay === today - 1) {
      this.say(`Good to hear you, detective. ${p.streak} days in a row. Keep that streak alive.`);
    }
  }

  private async onDigit(digit: string) {
    if (this.ended || this.checkExpired()) return;
    if (this.now().getTime() < this.quietUntil) return;
    this.cancel();
    if (this.pendingAccuse) this.pendingAccuse = null;
    return this.act(routeDigit(this.c, digit));
  }

  private async onSpeech(text: string) {
    if (this.ended || this.checkExpired()) return;
    if (this.now().getTime() < this.quietUntil) return;
    this.cancel();
    const t = text.trim();
    if (!t) return;
    if (this.line === null && this.pendingAccuse) {
      const s = this.pendingAccuse;
      this.pendingAccuse = null;
      return this.accuse(s, t, true);
    }
    return this.act(routeSpeech(this.c, t, this.line), t);
  }

  private onInterrupt(spoken: string) {
    this.cancel();
    // Keep the history honest: the caller only heard part of the reply.
    const h = this.history(this.line);
    const last = h[h.length - 1];
    if (last?.role === "assistant" && spoken) last.content = `${spoken}...`;
  }

  // ---------------------------------------------------------------- actions

  private async act(intent: Intent, utterance = "") {
    switch (intent.kind) {
      case "desk":
        if (this.line === null) return this.say("You're talking to me, detective. Say a name or press a number to grill a suspect.", false);
        return this.toDesk("Back at the desk. Who's next, detective? Or are you ready to name a culprit?");
      case "connect":
        // After the case is closed, naming a suspect while chatting is not a request to call them.
        if ((this.solved || this.strikes >= 2) && this.line === null && !explicitConnect(utterance)) return this.chat(utterance);
        return this.connect(intent.suspect);
      case "accuse":
        return this.accuse(intent.suspect, intent.reason);
      case "repeat":
        return this.say(this.c.briefing);
      case "help":
        return this.say(
          `Here's how it works. ${this.c.suspects.map((s) => `Press ${s.digit} for ${s.name.split(" ")[0]}`).join(", ")}. Press zero to come back to me. When you're sure, tell me who did it and what gave them away.`,
        );
      case "goodbye":
        this.say("Get some sleep, detective. The city will still be crooked tomorrow.");
        this.endSoon(4500);
        return;
      case "talk":
        if (this.line !== null) this.questions++;
        return this.chat(utterance);
    }
  }

  private connect(s: Suspect) {
    if (this.line === s.id) return this.say(`You're already on the line with ${s.name.split(" ")[0]}.`);
    this.line = null;
    this.setVoice(SERGEANT.voice);
    this.say(`Patching you through to ${s.name}.`, false);
    this.line = s.id;
    this.setVoice(s.voice);
    const first = this.history(s.id).length === 0;
    this.say(first ? s.pickup : `${s.name.split(" ")[0]} here again. What else, detective?`, true);
  }

  private toDesk(line: string) {
    this.line = null;
    this.setVoice(SERGEANT.voice);
    this.say(line, false);
  }

  private async accuse(s: Suspect, reason: string, followUp = false) {
    if (this.line !== null) this.toDesk("Back at the desk.");
    const clues = matchClues(this.c, reason);
    const correct = s.id === this.c.culprit;

    if (followUp && clues.length === 0 && correct && !this.cracked.has(s.id)) {
      // Right name, no evidence after being asked: don't loop, send them back out.
      return this.say(
        `Maybe so, detective, but I can't book ${s.name.split(" ")[0]} on that. Find me the lie that breaks their story, then call it in again.`,
      );
    }

    if (!followUp && clues.length === 0 && !(correct && this.cracked.has(s.id))) {
      // A name without evidence: ask for it instead of judging.
      this.pendingAccuse = s;
      return this.say(`${s.name.split(" ")[0]}, huh? A hunch won't hold up in court. What gave them away?`);
    }

    if (!correct) {
      this.strikes++;
      if (this.strikes >= 2) {
        const culprit = this.c.suspects.find((x) => x.id === this.c.culprit)!;
        this.sayVerdict(
          `No, detective. ${s.name} didn't do it, and while we argued, the real crook skipped town. It was ${culprit.name}. ${this.c.solution} Case closed, the hard way. Call back tomorrow for a new one.`,
        );
        await this.recordResult(0);
        return;
      }
      return this.say(
        `That doesn't add up, detective. I'm not booking ${s.name.split(" ")[0]} on that. One more wrong arrest and the captain takes the case off your desk. Keep digging.`,
      );
    }

    const seconds = Math.round((this.now().getTime() - this.startedAt.getTime()) / 1000);
    const points = score({
      correct: true,
      cluesMatched: Math.max(1, clues.length),
      questions: this.questions,
      seconds,
      cracked: this.cracked.has(s.id),
    });
    this.solved = true;
    const minutes = Math.max(1, Math.round(seconds / 60));
    this.sayVerdict(
      `That's it. That's our crook. ${this.c.solution} Case closed in about ${minutes} minute${minutes === 1 ? "" : "s"} and ${this.questions} questions. ` +
        `That's ${points} points. Rank: ${rankTitle(points)}. A new case comes in at midnight. Stay on the line to keep talking, or hang up and get some sleep.`,
    );
    await this.recordResult(points, seconds);
  }

  private async recordResult(points: number, seconds = 0) {
    const day = dayNumber(this.now());
    const prev = (await this.d.store.getCaller(this.caller.id)) ?? { lastSolvedDay: null, streak: 0, solved: 0 };
    const p = { ...prev };
    if (points > 0) {
      if (p.lastSolvedDay !== day) {
        p.streak = p.lastSolvedDay === day - 1 ? p.streak + 1 : 1;
        p.solved += 1;
      }
      p.lastSolvedDay = day;
      if (!p.bestToday || p.bestToday.day !== day || p.bestToday.points < points) p.bestToday = { day, points };
      const board = await this.d.store.board(day);
      await this.d.store.putBoard(
        day,
        mergeBoard(board, { id: this.caller.id, name: this.caller.name, points, seconds, questions: this.questions }),
      );
    } else {
      p.streak = 0;
    }
    await this.d.store.putCaller(this.caller.id, p);
  }

  // ---------------------------------------------------------------- speech

  private history(id: string | null): ChatMessage[] {
    const key = id ?? "__sergeant";
    let h = this.histories.get(key);
    if (!h) this.histories.set(key, (h = []));
    return h;
  }

  private systemFor(id: string | null): string {
    if (id === null) return sergeantPrompt(this.c, this.solved || this.strikes >= 2);
    const s = this.c.suspects.find((x) => x.id === id)!;
    return suspectPrompt(this.c, s, this.cracked.has(id));
  }

  private async chat(userText: string, hidden = false) {
    const speaker = this.line;
    const h = this.history(speaker);
    h.push({ role: "user", content: userText });
    while (h.length > MAX_HISTORY) h.shift();
    const messages: ChatMessage[] = [{ role: "system", content: this.systemFor(speaker) }, ...h];

    const myTurn = ++this.turn;
    const ac = new AbortController();
    this.abort = ac;
    const filter = new MarkerFilter();
    let said = "";
    let pending = "";
    try {
      for await (const delta of this.d.llm(messages, ac.signal)) {
        if (myTurn !== this.turn) return;
        let clean = filter.push(delta).replace(/[*_#`~]/g, "");
        if (!clean) continue;
        // Models sometimes glue sentences ("twenty.Look"); TTS reads that badly.
        if (/[.!?]$/.test(said) && /^[A-Z]/.test(clean)) clean = " " + clean;
        if (pending) this.d.send({ type: "text", token: pending, last: false });
        pending = clean;
        said += clean;
      }
      if (myTurn !== this.turn) return;
      const tail = filter.end().replace(/[*_#`~]/g, "");
      pending += tail;
      said += tail;
      if (!said.trim()) {
        pending = FALLBACK;
        said = FALLBACK;
      }
      this.d.send({ type: "text", token: pending, last: true });
    } catch (e) {
      if (ac.signal.aborted || myTurn !== this.turn) return;
      this.d.log?.(`llm error: ${(e as Error).message}`);
      if (pending) this.d.send({ type: "text", token: pending, last: false });
      this.d.send({ type: "text", token: said ? " ..." : FALLBACK, last: true });
      if (!said) h.pop();
      return;
    } finally {
      if (this.abort === ac) this.abort = null;
    }
    h.push({ role: "assistant", content: said.trim() });
    if (hidden) {
      // Don't keep the stage direction as if the detective said it.
      h.splice(h.length - 2, 1);
    }
    if (speaker && filter.markers.includes("CRACKED") && speaker === this.c.culprit) {
      this.cracked.add(speaker);
      this.d.log?.(`cracked ${speaker}`);
    }
  }

  /** Speak a fixed line. Switchboard lines (remember=false) stay out of the chat history, or the model starts imitating them. */
  private say(text: string, remember = true) {
    this.d.send({ type: "text", token: text, last: true });
    if (remember) this.history(this.line).push({ role: "assistant", content: text });
  }

  /**
   * The verdict: never cut off. Speech recognition often splits a long accusation in two, and the
   * second half used to interrupt the result. Caller input is ignored until it has been read out.
   */
  private sayVerdict(text: string) {
    this.d.send({ type: "text", token: text, last: true, interruptible: false, preemptible: false });
    this.history(null).push({ role: "assistant", content: text });
    this.quietUntil = this.now().getTime() + text.split(/\s+/).length * 420;
  }


  private setVoice(voice: string) {
    if (voice === this.voice) return;
    this.voice = voice;
    this.d.send({
      type: "language",
      ttsLanguage: this.d.ttsLanguage ?? "en-US",
      ...(this.d.ttsProvider ? { ttsProvider: this.d.ttsProvider } : {}),
      voice,
    });
  }

  private cancel() {
    this.turn++;
    this.abort?.abort();
    this.abort = null;
  }

  private armMaxCallTimer() {
    if (this.maxCallMs <= 0) return;
    const onTimeout = () => this.endForTimeout();
    if (this.d.later) {
      this.d.later(this.maxCallMs, onTimeout);
    } else {
      this.maxTimer = setTimeout(onTimeout, this.maxCallMs);
    }
  }

  private checkExpired(): boolean {
    if (this.maxCallMs > 0 && this.now().getTime() - this.startedAt.getTime() >= this.maxCallMs) {
      this.endForTimeout();
      return true;
    }
    return false;
  }

  private endForTimeout() {
    if (this.ended) return;
    this.ended = true;
    this.cancel();
    this.line = null;
    this.setVoice(SERGEANT.voice);
    this.say("Ten minutes on the clock, detective. We have to clear this line. Call back anytime.", false);
    this.endSoon(4500, "timeout");
  }

  close() {
    this.ended = true;
    this.cancel();
    if (this.maxTimer) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
  }

  private endSoon(ms: number, reason?: string) {
    this.ended = true;
    if (this.maxTimer) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
    const payload = reason ? { solved: this.solved, reason } : { solved: this.solved };
    const fn = () => this.d.send({ type: "end", handoffData: JSON.stringify(payload) });
    if (this.d.later) this.d.later(ms, fn);
    else setTimeout(fn, ms);
  }

  // For tests / simulator.
  get state() {
    return { line: this.line, questions: this.questions, cracked: [...this.cracked], solved: this.solved, strikes: this.strikes };
  }
}
