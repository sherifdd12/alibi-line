# Alibi Line

**A murder-mystery hotline.** Call a phone number, get tonight's case from the night-desk sergeant, then get patched through to each suspect and interrogate them yourself, out loud, in real time. Everyone hides something; only one of them did it. Catch the lie, call it in, and climb today's leaderboard. A new case every midnight.

Built for the Twilio Voice AI Hackathon, Track 2: The Voice-First NPC.

## How a call works

```
Caller ──PSTN──▶ Twilio number ──POST /voice──▶ Worker returns TwiML <ConversationRelay>
                     │                                         (welcome briefing, voice, hints, caseId)
                     └──── speech-to-text / text-to-speech ◀──WebSocket /relay──▶ CallSession
                                                                                    ├─ deterministic router (names, keypad, accusations)
                                                                                    ├─ case file (ground truth, never invented by the model)
                                                                                    ├─ LLM persona stream (OpenAI-compatible, token streaming)
                                                                                    └─ KV: caller streaks + daily leaderboard (hashed numbers)
```

* **One voice per character.** The app switches the TTS voice mid-call with a ConversationRelay `language` message every time the caller is patched to someone else, so the sergeant and the three suspects all sound different.
* **Fair-play mysteries.** Each case is a hand-written file: every suspect's alibi, the truth, an innocent secret (red herring), what they saw, and for the culprit the exact confrontation that makes them crack. The model only performs the character; it never decides who is guilty, so every case is solvable and consistent.
* **Deterministic call control.** Routing ("put me through to the bartender", keypad 1-3, 0 for the desk, "It was Felix because...") is plain code, not the LLM: fast, free and predictable on a phone line. The LLM streams only dialogue, token by token, for low latency.
* **Interruptions handled.** If the caller talks over a suspect, the in-flight generation is aborted and the history is trimmed to what was actually heard.
* **Cracking.** Confront the culprit with the right contradiction and they confess (the model emits a hidden `[[CRACKED]]` marker that is stripped from the audio stream); that's a score bonus.
* **Evidence-based verdicts.** Naming a suspect isn't enough. The sergeant asks what gave them away and checks the reason against the case's clues. Two wrong arrests and the case is lost.
* **Comes back.** Callers are recognised by a salted hash of their number: streaks, "you already solved today's case", and a public daily leaderboard showing only the last two digits.
* **Secure.** `X-Twilio-Signature` is validated on the webhook (HMAC-SHA1, constant-time compare).

## Run it locally (no phone needed)

```bash
npm install
npm test                      # 18 tests: router, clues, scoring, signature, full simulated calls
node tools/mock-llm.mjs &     # offline fake LLM on :8799 (or use a real key, below)
printf 'LLM_API_KEY=mock\nLLM_BASE_URL=http://127.0.0.1:8799\n' > .dev.vars
npx wrangler dev --port 8787
node tools/sim.mjs            # a fake phone call in your terminal: type what you'd say, "#2" presses 2
```

## Deploy

1. `npx wrangler kv namespace create ALIBI`, then paste the id into `wrangler.toml`.
2. Secrets (`TWILIO_AUTH_TOKEN` turns on webhook signature checks): `npx wrangler secret put LLM_API_KEY`, `TWILIO_AUTH_TOKEN`, `CALLER_SALT`.
3. `npx wrangler deploy`
4. In the Twilio console, set the phone number's "A call comes in" webhook to `https://<worker>/voice` (HTTP POST).

Any OpenAI-compatible chat endpoint works (`LLM_BASE_URL`, `LLM_MODEL`); the default is `openai/gpt-oss-120b` on Groq with `LLM_REASONING_EFFORT=low` for speed (first token in about 0.7 s).

## Writing a new case

Add an entry to `src/cases.ts`. The test suite checks that the culprit exists, has a crack condition and no red-herring secret, that every innocent has one, keypad digits are unique, and the briefing fits in about 35 seconds.

## License

MIT
