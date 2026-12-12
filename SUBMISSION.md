# Devpost submission draft: Alibi Line

**Track:** 2, The Voice-First NPC
**Tagline:** A murder-mystery hotline. Call in, grill the suspects out loud, catch the lie.
**Try it:** call `<PHONE>`. Web page and leaderboard: https://alibi-line.sherifdd.workers.dev
**Code:** https://github.com/sherifdd12/alibi-line (MIT)
**Video:** https://youtu.be/anOUjZyYU4g

## Inspiration
Old radio mysteries and murder-mystery parties, but you're the detective and every suspect actually picks up the phone. A phone call fits the genre: you can't see anyone's face, so you have to listen for the lie.

## What it does
You dial the number. Sergeant Dot Malone on the night desk reads you tonight's case, then patches you through to the three suspects, by name ("put me through to the bartender") or by keypad. Each suspect has their own voice, personality, alibi, secret and things they saw. Innocent suspects lie too, about something embarrassing. That's the red herring. The guilty one has a story that falls apart if you confront them with the right contradiction, and then they crack and confess on the line.

When you think you know, you tell the sergeant who did it and why. She checks your reasoning against the evidence. A hunch isn't enough, and two wrong arrests lose the case. Scores count speed, questions asked, extra evidence and whether you made the culprit crack. A new case rotates in every midnight, there's a public daily leaderboard, and the line remembers returning callers and their streaks.

## How we built it
- **Twilio ConversationRelay** handles speech-to-text, text-to-speech, barge-in and turn-taking. The `/voice` webhook returns TwiML with the briefing as `welcomeGreeting`, speech hints for the suspects' names and DTMF enabled.
- **One voice per character:** whenever the caller is patched to someone new, the server sends a ConversationRelay `language` message that switches the TTS voice mid-call. The cast uses Google Chirp3-HD voices.
- **Cloudflare Workers** hosts the webhook and the ConversationRelay WebSocket, with a `CallSession` per call. KV stores streaks and the leaderboard, keyed by a salted hash of the caller's number, so phone numbers are never stored.
- **The LLM only acts.** Each case is a hand-written file holding ground truth for every suspect: alibi, truth, secret, what they know, and for the culprit the exact condition that makes them crack. Routing, accusations, evidence matching and scoring are plain deterministic code, so every mystery is fair and solvable and the model can't invent a different culprit. Persona replies stream token by token from `gpt-oss-120b` on Groq for low latency. The culprit emits a hidden `[[CRACKED]]` marker, which is stripped from the audio stream.
- **Interruptions:** when the caller talks over a suspect, the in-flight generation is aborted and that suspect's memory is trimmed to what the caller actually heard.
- **Security:** the `X-Twilio-Signature` header is validated with HMAC-SHA1 and a constant-time compare.

## Challenges
- Callers name other suspects all the time while interrogating ("Leo says you left the bar"), so switching lines only happens on short, explicit requests.
- Keeping five characters consistent across a long call without letting the model decide the plot. The case file is the single source of truth.
- Making voice-switching and streaming feel natural on a real phone line.

## Accomplishments
- A full mystery you can solve in about five minutes with nothing but your voice.
- Seven hand-written cases, 18 automated tests including full simulated calls, and a terminal phone simulator for testing without a phone.

## What we learned
On the phone, latency and turn-taking matter more than clever prompts. Deterministic call control plus a streaming LLM for dialogue is a good split.

## What's next
More cases, including community-written ones, multiplayer "partner" calls and callbacks when a suspect "remembers something".

## Built with
twilio, conversationrelay, cloudflare-workers, typescript, groq, gpt-oss, google-tts, websockets
