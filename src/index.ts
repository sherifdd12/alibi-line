import * as Sentry from "@sentry/cloudflare";
import { CASES, caseById, caseForDate } from "./cases";
import { openAiCompatibleStream } from "./llm";
import { SERGEANT } from "./prompts";
import { CallSession } from "./session";
import { KvStore, MemoryStore, type Store, dayNumber, hashCaller } from "./store";
import { conversationRelayTwiml, relayTicket, validRelayTicket, validTwilioRequest } from "./twilio";
import { pageHtml } from "./page";

export interface Env {
  LLM_BASE_URL: string;
  LLM_API_KEY: string;
  LLM_MODEL: string;
  LLM_REASONING_EFFORT?: string;
  TWILIO_AUTH_TOKEN?: string;
  CALLER_SALT?: string;
  TTS_PROVIDER?: string;
  PUBLIC_PHONE?: string;
  /** "1" logs each turn (caller speech, keys, replies) for test calls; off by default. */
  LOG_DIALOGUE?: string;
  /** Account SID, for the test-call route only. */
  TWILIO_ACCOUNT_SID?: string;
  /** Bearer key for the /admin routes; unset = routes disabled. */
  TEST_CALL_KEY?: string;
  /** Play in the browser (Twilio Voice SDK): API key, its secret, and the TwiML App whose voice URL is /voice. */
  TWILIO_API_KEY?: string;
  TWILIO_API_SECRET?: string;
  TWIML_APP_SID?: string;
  CASE_OVERRIDE?: string;
  ALIBI?: KVNamespace;
  /** Sentry DSN; tracing is off when unset. */
  SENTRY_DSN?: string;
}

const memory = new MemoryStore();
const storeFor = (env: Env): Store => (env.ALIBI ? new KvStore(env.ALIBI) : memory);

function todaysCase(env: Env) {
  return (env.CASE_OVERRIDE && caseById(env.CASE_OVERRIDE)) || caseForDate(new Date());
}

const relaySecretFor = (env: Env): string => env.TWILIO_AUTH_TOKEN || env.CALLER_SALT || "alibi-line";

const TOKEN_RATE_LIMIT = 20;
const TOKEN_RATE_WINDOW_SEC = 600;

const handler = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === "/relay" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const ok = await validRelayTicket(relaySecretFor(env), url.searchParams.get("ticket"));
      if (!ok) return new Response("invalid relay ticket", { status: 403 });
      return relay(req, env, ctx);
    }

    if (url.pathname === "/voice" && req.method === "POST") {
      const form = await req.formData();
      const params: Record<string, string> = {};
      for (const [k, v] of form.entries()) params[k] = String(v);
      if (env.TWILIO_AUTH_TOKEN) {
        const ok = await validTwilioRequest(env.TWILIO_AUTH_TOKEN, req.url, params, req.headers.get("x-twilio-signature"));
        if (!ok) return new Response("bad signature", { status: 403 });
      }
      // Test runs (robot detective) may pick a case; needs the admin key.
      const testCase = env.TEST_CALL_KEY && params.testKey === env.TEST_CALL_KEY ? caseById(params.testCase ?? "") : undefined;
      const c = testCase ?? todaysCase(env);
      let returning: { solvedToday: boolean; streak: number } | null = null;
      if (!testCase && params.From) {
        const callerId = await hashCaller(params.From, env.CALLER_SALT ?? "alibi-line");
        const prof = await storeFor(env).getCaller(callerId);
        if (prof) {
          const today = dayNumber(new Date());
          const activeStreak = prof.lastSolvedDay === today || prof.lastSolvedDay === today - 1 ? prof.streak : 0;
          returning = { solvedToday: prof.lastSolvedDay === today, streak: activeStreak };
        }
      }
      const ticket = await relayTicket(relaySecretFor(env), Date.now() + 5 * 60_000);
      const wsUrl = `wss://${url.host}/relay?ticket=${encodeURIComponent(ticket)}`;
      const twiml = conversationRelayTwiml({
        wsUrl,
        greeting: CallSession.firstGreeting(c, returning),
        voice: SERGEANT.voice,
        ttsProvider: env.TTS_PROVIDER || "Google",
        hints: c.suspects.flatMap((s) => [s.name, ...s.aliases]).join(","),
        caseId: c.id,
        test: !!testCase,
      });
      return new Response(twiml, { headers: { "content-type": "text/xml" } });
    }

    if (url.pathname === "/api/board") {
      const day = dayNumber(new Date());
      const board = (await storeFor(env).board(day)).map(({ id: _id, ...rest }) => rest);
      return Response.json({ case: todaysCase(env).title, board });
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      const c = todaysCase(env);
      return new Response(pageHtml({ phone: env.PUBLIC_PHONE ?? "", browser: browserCalls(env), caseTitle: c.title, cases: CASES.length }), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/health") return new Response("ok");

    // Access token for playing in the browser. Identity is per browser ("web" + 6 digits),
    // so streaks and the leaderboard work the same as for phone callers.
    if (url.pathname === "/token" && req.method === "GET") {
      if (!browserCalls(env)) return new Response("browser play is off", { status: 404 });
      const id = url.searchParams.get("id") ?? "";
      if (!/^web\d{6}$/.test(id)) return new Response("bad id", { status: 400 });
      const isTest = !!env.TEST_CALL_KEY && (url.searchParams.get("testKey") === env.TEST_CALL_KEY || adminOk(req, env));
      if (!isTest) {
        const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
        const store = storeFor(env);
        if (store.allowRate && !(await store.allowRate(`tok:${ip}`, TOKEN_RATE_LIMIT, TOKEN_RATE_WINDOW_SEC))) {
          return new Response("too many requests", { status: 429, headers: { "retry-after": String(TOKEN_RATE_WINDOW_SEC) } });
        }
      }
      return Response.json({ token: await voiceToken(env, id) }, { headers: { "cache-control": "no-store" } });
    }

    // One-time setup for browser play (run by tools/setup-browser-calls.mjs): creates the TwiML App
    // pointing at /voice and an API key. Returns them once so the script can store them as secrets.
    if (url.pathname === "/admin/browser-setup" && req.method === "POST") {
      if (!adminOk(req, env)) return new Response("forbidden", { status: 403 });
      const apps = (await (await twilio(env, "/Applications.json?FriendlyName=alibi-line-sentry-web")).json()) as { applications?: { sid: string }[] };
      let appSid = apps.applications?.[0]?.sid;
      if (!appSid) {
        const a = (await (await twilio(env, "/Applications.json", new URLSearchParams({ FriendlyName: "alibi-line-sentry-web", VoiceUrl: `${url.origin}/voice`, VoiceMethod: "POST" }))).json()) as Record<string, string>;
        if (!a.sid) return Response.json({ error: "app: " + a.message }, { status: 502 });
        appSid = a.sid;
      }
      const k = (await (await twilio(env, "/Keys.json", new URLSearchParams({ FriendlyName: "alibi-line-sentry-web" }))).json()) as Record<string, string>;
      if (!k.sid) return Response.json({ error: "key: " + k.message }, { status: 502 });
      return Response.json({ appSid, keySid: k.sid, secret: k.secret });
    }

    // Start recording a live call (test runs only).
    if (url.pathname === "/admin/record" && req.method === "POST") {
      if (!adminOk(req, env)) return new Response("forbidden", { status: 403 });
      const sid = url.searchParams.get("sid") ?? "";
      if (!/^CA[0-9a-f]{32}$/.test(sid)) return new Response("bad sid", { status: 400 });
      const r = await twilio(env, `/Calls/${sid}/Recordings.json`, new URLSearchParams({ RecordingChannels: "dual" }));
      const j = (await r.json()) as Record<string, unknown>;
      return Response.json({ status: r.status, sid: j.sid, message: j.message });
    }

    // Status of a test call and its recordings (same key).
    if (url.pathname === "/admin/call" && req.method === "GET") {
      if (!adminOk(req, env)) return new Response("forbidden", { status: 403 });
      const sid = url.searchParams.get("sid") ?? "";
      if (!/^CA[0-9a-f]{32}$/.test(sid)) return new Response("bad sid", { status: 400 });
      const auth = { authorization: "Basic " + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`) };
      const base = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}`;
      const call = (await (await fetch(`${base}/Calls/${sid}.json`, { headers: auth })).json()) as Record<string, unknown>;
      const recs = (await (await fetch(`${base}/Calls/${sid}/Recordings.json`, { headers: auth })).json()) as { recordings?: { sid: string; duration: string }[] };
      const want = url.searchParams.get("audio");
      if (want) {
        const rec = recs.recordings?.find((x) => x.sid === want);
        if (!rec) return new Response("no such recording", { status: 404 });
        const a = await fetch(`${base}/Recordings/${rec.sid}.mp3`, { headers: auth });
        return new Response(a.body, { headers: { "content-type": "audio/mpeg" } });
      }
      const al = (await (await fetch("https://monitor.twilio.com/v1/Alerts?PageSize=20", { headers: auth })).json()) as { alerts?: { resource_sid: string; error_code: string; alert_text: string; date_created: string }[] };
      return Response.json({ status: call.status, duration: call.duration, price: call.price,
        recordings: recs.recordings?.map((x) => ({ sid: x.sid, duration: x.duration })),
        alerts: al.alerts?.slice(0, 8).map((a) => ({ for: a.resource_sid, code: a.error_code, at: a.date_created, text: decodeURIComponent((a.alert_text || "").replace(/\+/g, " ")).slice(0, 300) })) });
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

export default Sentry.withSentry(
  (env: Env) => ({
    dsn: env.SENTRY_DSN,
    enabled: !!env.SENTRY_DSN,
    tracesSampleRate: 1.0,
  }),
  handler,
);

function adminOk(req: Request, env: Env): boolean {
  return !!env.TEST_CALL_KEY && req.headers.get("authorization") === `Bearer ${env.TEST_CALL_KEY}`;
}

function browserCalls(env: Env): boolean {
  return !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_API_KEY && env.TWILIO_API_SECRET && env.TWIML_APP_SID);
}

const b64url = (b: Uint8Array | string) =>
  btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Twilio Access Token (JWT, HS256) with an outgoing Voice grant for the TwiML App. */
async function voiceToken(env: Env, identity: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT", cty: "twilio-fpa;v=1" }));
  const body = b64url(JSON.stringify({
    jti: `${env.TWILIO_API_KEY}-${now}`, iss: env.TWILIO_API_KEY, sub: env.TWILIO_ACCOUNT_SID, iat: now, nbf: now, exp: now + 900,
    grants: { identity, voice: { incoming: { allow: false }, outgoing: { application_sid: env.TWIML_APP_SID } } },
  }));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.TWILIO_API_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

function twilio(env: Env, path: string, body?: URLSearchParams, method?: string): Promise<Response> {
  return fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}${path}`, {
    method: method ?? (body ? "POST" : "GET"),
    headers: { authorization: "Basic " + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`) },
    body,
  });
}

function relay(req: Request, env: Env, ctx: ExecutionContext): Response {
  const pair = new WebSocketPair();
  const [client, server] = [pair[0], pair[1]];
  server.accept();

  let session: CallSession | null = null;
  let chain: Promise<void> = Promise.resolve();
  const llm = openAiCompatibleStream({ baseUrl: env.LLM_BASE_URL, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL, reasoningEffort: env.LLM_REASONING_EFFORT || undefined });
  const dialog = env.LOG_DIALOGUE === "1";
  let out = "";
  const send = (m: unknown) => {
    if (dialog) {
      const t = m as { type?: string; token?: string; last?: boolean; lang?: string; ttsLanguage?: string };
      if (t.type === "text") {
        out += t.token ?? "";
        if (t.last) { console.log(`<< ${out}`); out = ""; }
      } else if (t.type) console.log(`<< [${t.type}] ${JSON.stringify(m).slice(0, 160)}`);
    }
    try {
      server.send(JSON.stringify(m));
    } catch {
      /* socket closed */
    }
  };

  server.addEventListener("message", (ev) => {
    let msg: Record<string, any>;
    try {
      msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer));
    } catch {
      return;
    }
    if (dialog && msg.type === "prompt" && msg.last !== false) console.log(`>> ${msg.voicePrompt}`);
    if (dialog && msg.type === "dtmf") console.log(`>> [key ${msg.digit}]`);
    if (msg.type === "setup" && !session) {
      const c = caseById(String(msg.customParameters?.caseId ?? "")) ?? todaysCase(env);
      session = new CallSession({
        send,
        llm,
        // Robot test calls play for a throwaway in-memory board, never the public one.
        store: msg.customParameters?.test === "1" ? new MemoryStore() : storeFor(env),
        case: c,
        salt: env.CALLER_SALT ?? "alibi-line",
        ttsProvider: env.TTS_PROVIDER || "Google",
        log: (s) => console.log(s),
      });
    }
    if (!session) return;
    const s = session;
    // Interrupts and new prompts must cancel in-flight speech immediately,
    // so they are not queued behind the current turn.
    if (msg.type === "interrupt" || msg.type === "prompt" || msg.type === "dtmf") {
      // The socket outlives the upgrade request, so flush each turn's spans ourselves.
      // The SDK disposes its client when the upgrade request ends, so each turn runs in its own
      // short-lived Sentry scope (init, spans, flush) instead of the long-gone request's.
      const run = () => s.handle(msg).catch((e) => { Sentry.captureException(e); console.log("handle error", e); });
      const p = env.SENTRY_DSN
        ? Sentry._INTERNAL_wrapRequestHandler(
            { options: { dsn: env.SENTRY_DSN, tracesSampleRate: 1.0 }, request: req, context: ctx },
            async () => { await run(); return new Response(null, { status: 204 }); },
          ).then(() => undefined)
        : run();
      ctx.waitUntil(p);
      return;
    }
    chain = chain.then(() => s.handle(msg)).catch((e) => console.log("handle error", e));
    ctx.waitUntil(chain);
  });
  server.addEventListener("close", () => {
    session?.close();
    session = null;
  });

  return new Response(null, { status: 101, webSocket: client });
}
