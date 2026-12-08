import { CASES, caseById, caseForDate } from "./cases";
import { openAiCompatibleStream } from "./llm";
import { SERGEANT } from "./prompts";
import { CallSession } from "./session";
import { KvStore, MemoryStore, type Store, dayNumber } from "./store";
import { conversationRelayTwiml, validTwilioRequest } from "./twilio";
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
  CASE_OVERRIDE?: string;
  ALIBI?: KVNamespace;
}

const memory = new MemoryStore();
const storeFor = (env: Env): Store => (env.ALIBI ? new KvStore(env.ALIBI) : memory);

function todaysCase(env: Env) {
  return (env.CASE_OVERRIDE && caseById(env.CASE_OVERRIDE)) || caseForDate(new Date());
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === "/relay" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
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
      const c = todaysCase(env);
      const wsUrl = `wss://${url.host}/relay`;
      const twiml = conversationRelayTwiml({
        wsUrl,
        greeting: CallSession.firstGreeting(c),
        voice: SERGEANT.voice,
        ttsProvider: env.TTS_PROVIDER || "Google",
        hints: c.suspects.flatMap((s) => [s.name, ...s.aliases]).join(","),
        caseId: c.id,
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
      return new Response(pageHtml({ phone: env.PUBLIC_PHONE ?? "", caseTitle: c.title, cases: CASES.length }), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/health") return new Response("ok");
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

function relay(req: Request, env: Env, ctx: ExecutionContext): Response {
  const pair = new WebSocketPair();
  const [client, server] = [pair[0], pair[1]];
  server.accept();

  let session: CallSession | null = null;
  let chain: Promise<void> = Promise.resolve();
  const llm = openAiCompatibleStream({ baseUrl: env.LLM_BASE_URL, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL, reasoningEffort: env.LLM_REASONING_EFFORT || undefined });
  const send = (m: unknown) => {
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
    if (msg.type === "setup" && !session) {
      const c = caseById(String(msg.customParameters?.caseId ?? "")) ?? todaysCase(env);
      session = new CallSession({
        send,
        llm,
        store: storeFor(env),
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
      const p = s.handle(msg).catch((e) => console.log("handle error", e));
      ctx.waitUntil(p);
      return;
    }
    chain = chain.then(() => s.handle(msg)).catch((e) => console.log("handle error", e));
    ctx.waitUntil(chain);
  });
  server.addEventListener("close", () => {
    session = null;
  });

  return new Response(null, { status: 101, webSocket: client });
}
