// Twilio request signature check (X-Twilio-Signature), Web Crypto only.
// https://www.twilio.com/docs/usage/security#validating-requests

export async function twilioSignature(authToken: string, url: string, params: Record<string, string>): Promise<string> {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  let bin = "";
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
  return btoa(bin);
}

export async function validTwilioRequest(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | null,
): Promise<boolean> {
  if (!signature) return false;
  const expected = await twilioSignature(authToken, url, params);
  return constantTimeEqual(expected, signature);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function hmacSha256Url(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return toBase64Url(sig);
}

/** Short-lived HMAC ticket attached by /voice to the ConversationRelay WSS URL. */
export async function relayTicket(secret: string, expMs: number): Promise<string> {
  const exp = String(Math.floor(expMs));
  const sig = await hmacSha256Url(secret, `relay:${exp}`);
  return `${exp}.${sig}`;
}

export async function validRelayTicket(secret: string, ticket: string | null, nowMs = Date.now()): Promise<boolean> {
  if (!ticket || !secret) return false;
  const dot = ticket.indexOf(".");
  if (dot <= 0) return false;
  const expStr = ticket.slice(0, dot);
  const sig = ticket.slice(dot + 1);
  if (!/^\d{10,16}$/.test(expStr) || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= nowMs || exp > nowMs + 15 * 60_000) return false;
  const expected = await hmacSha256Url(secret, `relay:${expStr}`);
  return constantTimeEqual(expected, sig);
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export interface RelayOptions {
  wsUrl: string;
  greeting: string;
  voice: string;
  ttsProvider?: string;
  language?: string;
  hints?: string;
  caseId?: string;
  /** Robot test call: results stay out of the real leaderboard. */
  test?: boolean;
}

export function conversationRelayTwiml(o: RelayOptions): string {
  const attrs: Record<string, string> = {
    url: o.wsUrl,
    welcomeGreeting: o.greeting,
    language: o.language ?? "en-US",
    voice: o.voice,
    dtmfDetection: "true",
    interruptible: "any",
    welcomeGreetingInterruptible: "any",
    ignoreBackchannel: "false",
    ...(o.ttsProvider ? { ttsProvider: o.ttsProvider } : {}),
    ...(o.hints ? { hints: o.hints } : {}),
  };
  const a = Object.entries(attrs).map(([k, v]) => `${k}="${escapeXml(v)}"`).join(" ");
  const param = (o.caseId ? `<Parameter name="caseId" value="${escapeXml(o.caseId)}"/>` : "") + (o.test ? `<Parameter name="test" value="1"/>` : "");
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay ${a}>${param}</ConversationRelay></Connect></Response>`;
}
