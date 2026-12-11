// One-time: creates the key that unlocks POST /admin/robot-call (test calls without a phone).
// Writes it to .secrets.env (gitignored) and stores it as the Worker secret TEST_CALL_KEY.
// Also stores the Twilio Account SID (kept out of the repo) as the secret TWILIO_ACCOUNT_SID.
// Run from the project folder:  node tools/setup-test-key.mjs AC...
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const file = ".secrets.env";
let text = existsSync(file) ? readFileSync(file, "utf8") : "";
let key = text.match(/^TEST_CALL_KEY=(.+)$/m)?.[1]?.trim();
if (!key) {
  key = randomBytes(24).toString("hex");
  text = text.replace(/\n?$/, "\n") + `TEST_CALL_KEY=${key}\n`;
  writeFileSync(file, text);
}
const sid = process.argv[2];
if (!/^AC[0-9a-f]{32}$/.test(sid ?? "")) throw new Error("usage: node tools/setup-test-key.mjs <Account SID starting with AC>");
const put = (name, value) => spawnSync("npx", ["wrangler", "secret", "put", name], { input: value, stdio: ["pipe", "inherit", "inherit"], shell: true }).status;
if (put("TWILIO_ACCOUNT_SID", sid) !== 0) throw new Error("wrangler failed");
const r = spawnSync("npx", ["wrangler", "secret", "put", "TEST_CALL_KEY"], { input: key, stdio: ["pipe", "inherit", "inherit"], shell: true });
console.log(r.status === 0 ? "TEST_CALL_KEY is set. Tell Claude: done." : "wrangler failed, see above.");
