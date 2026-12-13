---
title: I traced my phone-call detective game with Sentry and found the words my players were losing
published: false
tags: devchallenge, sentrychallenge, ai, cloudflare
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02).*

## The agent

**Alibi Line** is a detective game you play on a real phone call (or in your browser). You call a police hotline, and four AI voices pick up: the night-desk sergeant, Dot Malone, and three suspects. You grill the suspects, catch a lie, then tell the sergeant who did it and why.

- Play in your browser: https://alibi-line-sentry.sherifdd.workers.dev (the traced copy used for this post)
- 2-minute demo video: https://youtu.be/anOUjZyYU4g
- Code: https://github.com/sherifdd12/alibi-line (the tracing work is on the `sentry` branch)

How it works, in one line per layer:

- **Twilio ConversationRelay** handles speech-to-text and text-to-speech, and streams the caller's words to my server over a WebSocket.
- **A Cloudflare Worker** runs the game. Every caller turn goes through deterministic *tools* first: `route_speech` / `route_keypad` (who is the caller talking to?), `match_clues` (does this accusation cite real evidence?), and the verdict.
- **One model call** (`openai/gpt-oss-120b` on Groq, streamed) plays whichever persona is on the line.

That split is deliberate: the model only *talks*. Routing, evidence, and the verdict stay as plain code, so the game can't be argued into a wrong ending. But it also means a lot can go wrong between the caller's mouth and the model, and before this challenge I couldn't see any of it.

## What I traced

I used `@sentry/cloudflare` with manual Agent Tracing spans:

| Span | What it covers |
|---|---|
| `gen_ai.invoke_agent` | One caller turn, named after the persona on the line (`invoke_agent Carl Dunn`). Carries `gen_ai.conversation.id` = the Twilio call SID, so one phone call = one Conversation. |
| `gen_ai.execute_tool` | Each routing decision: `route_speech`, `route_keypad`, `match_clues`, and (after the fixes below) `fragment_check`. The arguments hold what the caller actually said, and the result holds where the call went. |
| `gen_ai.chat` | The streamed model call: model, reasoning level, system prompt, input/output messages, token usage (input, output, reasoning), time to first chunk, tokens per second. |

![One caller turn: invoke_agent → tools → the streamed gen_ai.chat call, with model, reasoning level, tokens and cost](https://raw.githubusercontent.com/sherifdd12/alibi-line/sentry/screenshots/1-2-carl-turn-chat-span.jpg)

## How it performs

From 13 model calls in a batch of robot test calls (a headless browser that plays full cases with a synthetic voice):

- **Time to first chunk: 0.31 s on average, 0.52 s at worst.** On a phone call that's what matters: the TTS starts speaking at the first chunk.
- **Whole model call: 0.38 s on average, 0.68 s at worst.**
- **Tokens per turn: about 740 in, 61 out**, of which about 17 are reasoning tokens (`reasoning_effort: low`).
- **About 90% of the input is the persona's system prompt** (case facts, the suspect's secret, speaking rules). The conversation itself is small. That's the obvious next saving: prompt caching would cut most of the input bill.
- **Cost:** Sentry's Agents view estimated **$0.0035 for every model call in all the test calls behind this post** combined. A whole case costs a fraction of a cent in model time. On a phone game, the phone minutes cost far more than the AI.

The routing tools show as **0.00 ms**. That's real, and it's a Cloudflare quirk worth knowing: Workers only advance the clock on I/O, so pure CPU work inside one request reads as zero time.

![Sentry Agents overview: estimated cost, agent runs per persona, tool calls](https://raw.githubusercontent.com/sherifdd12/alibi-line/sentry/screenshots/4a-agents-dashboard.jpg)

## What went wrong (three things)

### 1. My first traces were empty

After the first deploy, I saw HTTP spans for `/voice`, `/token` and the Twilio API, but **not one `gen_ai` span**.

The cause: `withSentry` creates a client per request and disposes of it when the request ends. A phone call is a WebSocket, so the "request" (the upgrade) ends in milliseconds and returns `101`. Every turn of the call happens afterwards, inside `message` listeners, after the client is gone.

**Fix:** each WebSocket turn now runs inside its own short-lived Sentry scope, which inits, records the turn's spans, and flushes:

```ts
server.addEventListener("message", (ev) => {
  // ...
  const run = () => session.handle(msg);
  ctx.waitUntil(
    Sentry._INTERNAL_wrapRequestHandler(
      { options: { dsn: env.SENTRY_DSN, tracesSampleRate: 1.0 }, request: req, context: ctx },
      async () => { await run(); return new Response(null, { status: 204 }); },
    ),
  );
});
```

If you trace anything long-lived on Workers (WebSockets, voice, realtime), you'll hit this.

### 2. Players' words were disappearing (the big one)

My robot test suite passed 7 of 7 cases yesterday. Today, after a round of changes, three cases failed at the very last step, the accusation. Same script, same cases.

The `route_speech` tool spans showed exactly what the game *received* when the robot said
"Sergeant, I accuse Carl Dunn. Owen heard the safe beeps at one oh five when only Carl was in the control room":

| Tool call | Argument (what arrived) | Result |
|---|---|---|
| `route_speech` | `"Sergeant,"` | `desk` (the sergeant answers "You're talking to me…") |
| *(nothing)* | *"I accuse Carl Dunn"*: never arrived | |
| `route_speech` | `"Owen heard the safe beeps at 01:05 when only Carl was in the control room."` | `connect → owen` |

So the most important sentence in the game was split in three, the middle (the actual accusation) was lost, and the evidence half was routed as "put me through to Owen". The player hears a transfer instead of a verdict.

![route_speech input: only the evidence half arrived](https://raw.githubusercontent.com/sherifdd12/alibi-line/sentry/screenshots/3a-before-route-speech-input.jpg)

![route_speech output: routed as a transfer to Owen instead of an accusation](https://raw.githubusercontent.com/sherifdd12/alibi-line/sentry/screenshots/3a-before-route-speech-output.jpg)

The robot was speaking while the sergeant was still talking. Real players do that all the time. ConversationRelay's `ignoreBackchannel="true"` had been on since the first version (it stops short "uh-huh"s from interrupting the voices), and the traces pointed to it swallowing real words spoken over the game's voice too.

**Fixes, each one checked by re-running the same early-talking call and reading the new trace:**

1. **`ignoreBackchannel="false"`.** After the change, the same call delivered `"Sergeant, I accuse Carl Dunn."` intact, and the case was solved.

![After the fix: the full accusation arrives, fragment_check and match_clues run, and the case is solved](https://raw.githubusercontent.com/sherifdd12/alibi-line/sentry/screenshots/3b-after-fix-accusation-trace.jpg)

2. **A `fragment_check` tool.** A bare `"Sergeant,"` at the desk, or the suspect's own name on their line (`"Owen."`), is half a sentence, not a turn. The game now waits for the rest instead of answering it.
3. **Hold evidence instead of transferring.** If an utterance at the desk names people *and* matches a real clue, but doesn't ask to talk to anyone, it's half of an accusation. The sergeant now asks "Who are you booking for it?" and books the next name with that evidence.

### 3. Wasted model calls

Before the fragment check, `"Owen."` (the robot addressing Owen by name, cut off by speech recognition) produced a full `gen_ai.chat` call: about 730 input tokens for Owen to answer a one-word non-question, while the caller's real question was still arriving. That answer then got interrupted by the real question. Now the trace shows `fragment_check → {"fragment": true}` and no `chat` span at all.

## Bonus: Conversations

Because every span carries `gen_ai.conversation.id` = the Twilio call SID, each phone call reads as one Conversation in Sentry: every turn, every persona switch (the agent name changes from the sergeant to Carl Dunn and back), and the verdict (`alibi.verdict: solved`, `alibi.points`).

That's the view I'll keep using. A call that ends without a verdict is now a query, not a mystery.

![Each phone call is one Conversation](https://raw.githubusercontent.com/sherifdd12/alibi-line/sentry/screenshots/4b-conversations.jpg)

One funny find here: Sentry titled several calls **"API key help"**. My keypad turns were logged as `[key 2]`, so to a summarizer the first message of the call looked like someone asking about a key. I now log them as `(caller pressed 2 on the keypad)`. That's small, but it's the same lesson as the big bug: what you log as the input *is* the input, as far as anyone reading the trace is concerned.

## What I'd tell you before you trace a voice agent

- Trace the deterministic steps as tools, not just the model. Every bug I found was in the routing, not in the LLM.
- Put what the user *actually said* in the tool arguments. Speech-to-text output is the input your agent really gets, and it's not what you think it is.
- On Workers, give WebSocket turns their own Sentry scope, and don't trust in-request CPU timings.
