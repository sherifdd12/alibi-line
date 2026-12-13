// Minimal streaming client for any OpenAI-compatible chat endpoint
// (Groq, Gemini's OpenAI endpoint, OpenRouter, a local server...).
import * as Sentry from "@sentry/cloudflare";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmConfig {
  baseUrl: string; // e.g. https://api.groq.com/openai/v1
  apiKey: string;
  model: string;
  /** For reasoning models (gpt-oss, qwen3): "none" | "low" | ... Sent as reasoning_effort. */
  reasoningEffort?: string;
}

export type ChatStream = (messages: ChatMessage[], signal?: AbortSignal, agent?: string) => AsyncIterable<string>;

export function openAiCompatibleStream(cfg: LlmConfig): ChatStream {
  return async function* (messages, signal, agent) {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const turns = messages.filter((m) => m.role !== "system");
    const maxTokens = cfg.reasoningEffort && cfg.reasoningEffort !== "none" ? 700 : 160;
    // One gen_ai.chat span per model call, kept open for the whole stream (Sentry Agent Tracing).
    const span = Sentry.startInactiveSpan({
      op: "gen_ai.chat",
      name: `chat ${cfg.model}`,
      attributes: {
        "gen_ai.operation.name": "chat",
        "gen_ai.provider.name": providerOf(cfg.baseUrl),
        "gen_ai.request.model": cfg.model,
        "gen_ai.request.temperature": 0.8,
        "gen_ai.request.max_tokens": maxTokens,
        ...(cfg.reasoningEffort ? { "gen_ai.request.reasoning.level": cfg.reasoningEffort } : {}),
        ...(agent ? { "gen_ai.agent.name": agent } : {}),
        "gen_ai.system_instructions": system,
        "gen_ai.input.messages": JSON.stringify(turns),
        "gen_ai.response.streaming": true,
      },
    });
    const t0 = Date.now();
    let first = 0;
    let text = "";
    let model = cfg.model;
    let finish = "";
    let usage: Record<string, any> | null = null;
    let failed = false;
    try {
      const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          stream: true,
          stream_options: { include_usage: true },
          temperature: 0.8,
          // Reasoning tokens count against the budget, so give reasoning models room.
          max_tokens: maxTokens,
          ...(cfg.reasoningEffort ? { reasoning_effort: cfg.reasoningEffort } : {}),
        }),
        signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") return;
          try {
            const j = JSON.parse(data);
            if (j?.model) model = j.model;
            const u = j?.usage ?? j?.x_groq?.usage;
            if (u) usage = u;
            const fr = j?.choices?.[0]?.finish_reason;
            if (fr) finish = fr;
            const delta = j?.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta.length) {
              if (!first) first = Date.now();
              text += delta;
              yield delta;
            }
          } catch {
            // ignore keep-alives / partial junk
          }
        }
      }
    } catch (e) {
      if (!signal?.aborted) {
        failed = true;
        span.setStatus({ code: 2, message: "internal_error" });
        span.setAttribute("error.type", (e as Error).message.startsWith("LLM HTTP") ? "llm_http_error" : "llm_stream_error");
      }
      throw e;
    } finally {
      const secs = (Date.now() - t0) / 1000;
      span.setAttribute("gen_ai.response.model", model);
      if (first) span.setAttribute("gen_ai.response.time_to_first_chunk", (first - t0) / 1000);
      if (finish) span.setAttribute("gen_ai.response.finish_reasons", JSON.stringify([finish]));
      if (signal?.aborted && !failed) span.setAttribute("alibi.interrupted", true);
      span.setAttribute("gen_ai.output.messages", JSON.stringify([{ role: "assistant", content: text }]));
      if (usage) {
        const inp = Number(usage.prompt_tokens ?? 0);
        const out = Number(usage.completion_tokens ?? 0);
        span.setAttribute("gen_ai.usage.input_tokens", inp);
        span.setAttribute("gen_ai.usage.output_tokens", out);
        span.setAttribute("gen_ai.usage.total_tokens", inp + out);
        const reasoning = usage.completion_tokens_details?.reasoning_tokens;
        if (reasoning != null) span.setAttribute("gen_ai.usage.reasoning.output_tokens", Number(reasoning));
        const cached = usage.prompt_tokens_details?.cached_tokens;
        if (cached != null) span.setAttribute("gen_ai.usage.cache_read.input_tokens", Number(cached));
        if (out && secs > 0) span.setAttribute("gen_ai.response.tokens_per_second", out / secs);
      }
      span.end();
    }
  };
}

function providerOf(baseUrl: string): string {
  if (baseUrl.includes("groq")) return "groq";
  if (baseUrl.includes("openrouter")) return "openrouter";
  if (baseUrl.includes("googleapis")) return "gcp.gemini";
  return "openai";
}

/**
 * Removes [[MARKER]] tags from a token stream without delaying normal text.
 * Text after a "[" is held back only until we know whether it starts a marker.
 */
export class MarkerFilter {
  private held = "";
  readonly markers: string[] = [];

  push(chunk: string): string {
    this.held += chunk;
    let out = "";
    while (this.held.length) {
      const i = this.held.indexOf("[");
      if (i < 0) {
        out += this.held;
        this.held = "";
        break;
      }
      out += this.held.slice(0, i);
      this.held = this.held.slice(i);
      if (this.held.length < 2) break; // need to see the next char
      if (this.held[1] !== "[") {
        out += this.held[0];
        this.held = this.held.slice(1);
        continue;
      }
      const end = this.held.indexOf("]]");
      if (end < 0) {
        if (this.held.length > 40) {
          // Not a marker after all; release it.
          out += this.held;
          this.held = "";
        }
        break;
      }
      this.markers.push(this.held.slice(2, end).trim().toUpperCase());
      this.held = this.held.slice(end + 2);
    }
    return out;
  }

  end(): string {
    const rest = this.held.startsWith("[[") ? "" : this.held;
    this.held = "";
    return rest;
  }
}

/** Strip anything a TTS engine would read out badly. */
export function speechClean(s: string): string {
  return s.replace(/[*_#`~]/g, "").replace(/\((?:[^)]{0,40})\)/g, (m) => (/^\((sighs?|laughs?|pause|beat)/i.test(m) ? "" : m));
}
