// Fake phone call against a running worker (default http://localhost:8787).
// Usage:
//   node tools/sim.mjs                      interactive: type what you'd say; "#3" presses 3
//   node tools/sim.mjs "#1" "hello" "#0"    scripted: each arg is one turn
// Prints what Twilio would speak, tagged with the current voice.
import WebSocket from "ws";
import readline from "node:readline";

const base = process.env.SIM_URL ?? "http://localhost:8787";
const from = process.env.SIM_FROM ?? "+15550104242";

const voiceRes = await fetch(`${base}/voice`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ CallSid: "CAsim", From: from, To: "+15550000000" }),
});
const twiml = await voiceRes.text();
const greeting = /welcomeGreeting="([^"]*)"/.exec(twiml)?.[1]?.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const caseId = /name="caseId" value="([^"]*)"/.exec(twiml)?.[1];
const relayUrl = /url="([^"]*)"/.exec(twiml)?.[1]?.replace(/&amp;/g, "&");
const ticket = relayUrl ? new URL(relayUrl).searchParams.get("ticket") : null;
console.log(`\n[TwiML ${voiceRes.status}] case=${caseId}\nSERGEANT (greeting): ${greeting}\n`);

const ws = new WebSocket(base.replace(/^http/, "ws") + "/relay" + (ticket ? `?ticket=${encodeURIComponent(ticket)}` : ""));
let voice = "sergeant";
let line = "";
let resolveTurn = null;

ws.on("message", (buf) => {
  const m = JSON.parse(buf.toString());
  if (m.type === "language") voice = m.voice;
  if (m.type === "text") {
    line += m.token;
    if (m.last) {
      console.log(`  ${voice.replace("en-US-Chirp3-HD-", "")}: ${line.trim()}`);
      line = "";
      clearTimeout(resolveTurn?.t);
      if (resolveTurn) resolveTurn.t = setTimeout(resolveTurn.done, 700);
    }
  }
  if (m.type === "end") {
    console.log("  [call ended by app]");
    process.exit(0);
  }
});

await new Promise((r) => ws.on("open", r));
ws.send(JSON.stringify({ type: "setup", callSid: "CAsim", from, to: "+15550000000", customParameters: { caseId } }));

function turn(input) {
  return new Promise((done) => {
    resolveTurn = { done, t: setTimeout(done, 15000) };
    if (input.startsWith("#")) {
      for (const d of input.slice(1)) ws.send(JSON.stringify({ type: "dtmf", digit: d }));
    } else {
      ws.send(JSON.stringify({ type: "prompt", voicePrompt: input, lang: "en-US", last: true }));
    }
  });
}

const script = process.argv.slice(2);
if (script.length) {
  await new Promise((r) => setTimeout(r, 800));
  for (const s of script) {
    console.log(`> ${s}`);
    await turn(s);
  }
  ws.close();
  process.exit(0);
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: "> " });
  rl.prompt();
  for await (const l of rl) {
    if (l.trim()) await turn(l.trim());
    rl.prompt();
  }
}
