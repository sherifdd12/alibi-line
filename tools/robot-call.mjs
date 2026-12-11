// Test call without a phone: Twilio dials the game's own number, a scripted detective
// (TwiML <Say>/<Play digits>) plays the caller, the call is recorded, and the mp3 is saved.
// Cost: a few US cents per minute from the Twilio balance.
//   node tools/robot-call.mjs [out.mp3]
// Needs TEST_CALL_KEY in .secrets.env (node tools/setup-test-key.mjs).
import { readFileSync, writeFileSync } from "node:fs";

const BASE = process.env.ALIBI_URL || "https://alibi-line.sherifdd.workers.dev";
const key = readFileSync(".secrets.env", "utf8").match(/^TEST_CALL_KEY=(.+)$/m)?.[1]?.trim();
if (!key) throw new Error("no TEST_CALL_KEY in .secrets.env");
const out = process.argv[2] || "robot-call.mp3";
const H = { authorization: `Bearer ${key}` };

const say = (t) => `<Say voice="Polly.Matthew">${t}</Say>`;
const wait = (s) => `<Pause length="${s}"/>`;
const key_ = (d) => `<Play digits="w${d}"/>`;
// Script for "The Blue Ribbon Swap" (pie). The briefing is long, so the robot waits first.
const twiml = `<Response>${[
  wait(40),
  key_(3), wait(9),
  say("Marco, who came in through the volunteer gate around noon?"), wait(16),
  key_(2), wait(9),
  say("June, what time did you get to the fair today?"), wait(14),
  say("The gate scanner logged your badge at twelve ten. You were here early."), wait(14),
  key_(0), wait(6),
  say("Sergeant, I accuse June Pell. The scanner logged her badge at twelve ten, so her flight story is a lie."), wait(22),
].join("")}<Hangup/></Response>`;

const r = await fetch(`${BASE}/admin/robot-call`, { method: "POST", headers: H, body: twiml });
const j = await r.json();
console.log("call:", j);
if (!j.sid) process.exit(1);

let info;
for (let i = 0; i < 60; i++) {
  await new Promise((res) => setTimeout(res, 10000));
  info = await (await fetch(`${BASE}/admin/call?sid=${j.sid}`, { headers: H })).json();
  process.stdout.write(`  ${info.status} ${info.duration ?? ""}\n`);
  if (["completed", "failed", "busy", "no-answer", "canceled"].includes(info.status) && (info.recordings?.length || info.status !== "completed" || i > 40)) break;
}
console.log("final:", info);
const rec = info?.recordings?.[0];
if (rec) {
  const a = await fetch(`${BASE}/admin/call?sid=${j.sid}&audio=${rec.sid}`, { headers: H });
  writeFileSync(out, Buffer.from(await a.arrayBuffer()));
  console.log("saved", out, rec.duration + "s");
}
