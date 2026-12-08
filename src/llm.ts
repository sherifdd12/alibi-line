// Minimal streaming client for any OpenAI-compatible chat endpoint
// (Groq, Gemini's OpenAI endpoint, OpenRouter, a local server...).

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

export type ChatStream = (messages: ChatMessage[], signal?: AbortSignal) => AsyncIterable<string>;

export function openAiCompatibleStream(cfg: LlmConfig): ChatStream {
  return async function* (messages, signal) {
    const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        stream: true,
        temperature: 0.8,
        // Reasoning tokens count against the budget, so give reasoning models room.
        max_tokens: cfg.reasoningEffort && cfg.reasoningEffort !== "none" ? 700 : 160,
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
          const delta = JSON.parse(data)?.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta.length) yield delta;
        } catch {
          // ignore keep-alives / partial junk
        }
      }
    }
  };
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
