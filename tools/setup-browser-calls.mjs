// One-time: turns on "Play in your browser". Asks the deployed Worker to create the TwiML App
// (voice URL /voice) and a Twilio API key, then stores them as Worker secrets.
// Nothing is printed or written to disk except by wrangler itself.
// Run from the project folder:  node tools/setup-browser-calls.mjs
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const BASE = process.env.ALIBI_URL || "https://alibi-line.sherifdd.workers.dev";
const key = readFileSync(".secrets.env", "utf8").match(/^TEST_CALL_KEY=(.+)$/m)?.[1]?.trim();
if (!key) throw new Error("no TEST_CALL_KEY in .secrets.env (run tools/setup-test-key.mjs first)");

const r = await fetch(`${BASE}/admin/browser-setup`, { method: "POST", headers: { authorization: `Bearer ${key}` } });
const j = await r.json();
if (!j.secret) throw new Error("setup failed: " + JSON.stringify(j));

const put = (name, value) =>
  spawnSync("npx", ["wrangler", "secret", "put", name], { input: value, stdio: ["pipe", "inherit", "inherit"], shell: true }).status === 0;
const ok = put("TWIML_APP_SID", j.appSid) && put("TWILIO_API_KEY", j.keySid) && put("TWILIO_API_SECRET", j.secret);
console.log(ok ? "Browser play is ON. Tell Claude: done." : "wrangler failed, see above.");
