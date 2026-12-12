# Devpost submission: Alibi Line

**Project name:** Alibi Line
**Tagline (short):** A murder-mystery hotline. Call in, interrogate live AI suspects out loud, catch the lie, name the culprit.
**Track:** 2, The Voice-First NPC
**Phone number:** +1 979 612 2923
**Play in the browser (no phone needed):** https://alibi-line.sherifdd.workers.dev
**Code:** https://github.com/sherifdd12/alibi-line (MIT)
**Video:** https://youtu.be/anOUjZyYU4g
**Built with:** twilio, conversationrelay, twilio-voice-sdk, cloudflare-workers, typescript, websockets, groq, gpt-oss, google-chirp3-hd

---

## Inspiration

Old radio mysteries and murder-mystery parties, except you are the detective and every suspect actually picks up the phone. A phone call suits the genre: you can't see anyone's face, so you have to listen for the lie.

## What it does

You dial the number. Sergeant Dot Malone on the night desk reads you tonight's case, then patches you through to the three suspects, by name ("put me through to Marco") or by keypad. Each suspect has their own voice, personality, alibi, secret and things they saw.

Everyone lies about something. Innocent suspects hide something embarrassing, which is the red herring. The culprit has a story that only falls apart when you confront them with the right contradiction; then they crack and confess on the line. Vague accusations ("you did it, you're lying") just get denied.

When you're sure, you go back to the desk and tell the sergeant who did it and why. She checks your reasoning against the case's evidence: a name without a reason gets "a hunch won't hold up in court", and two wrong arrests lose the case. Points reward fewer questions, a faster solve, extra evidence and making the culprit crack. A new hand-written case rotates in every midnight, there is a daily leaderboard, and the line remembers returning callers and their streaks.

You can talk over anyone at any time: over the briefing to skip ahead, over a suspect to cut their alibi short. The one thing you can't talk over is the verdict.

**No phone? No problem.** The web page has a "Play in your browser" button (Twilio Voice SDK) that places the same call over your microphone, with an on-screen keypad. Judges anywhere in the world can play for free.

## How we built it

- **Twilio Conversation Relay** does speech-to-text, text-to-speech, barge-in and DTMF. The `/voice` webhook returns TwiML with the case briefing as `welcomeGreeting`, speech hints for the suspects' names, DTMF detection and `interruptible="any"`.
- **One voice per character.** When the caller is patched to someone new, the server sends a Conversation Relay `language` message that switches the TTS voice mid-call, in the same turn as the routing decision. The cast uses Google Chirp3-HD voices.
- **Cloudflare Workers** hosts the webhook and the Conversation Relay WebSocket, with one `CallSession` per call. KV stores streaks and the leaderboard, keyed by a salted hash of the caller ID, so phone numbers are never stored.
- **The LLM only acts.** Each case is a hand-written file holding the ground truth for every suspect: alibi, truth, secret, what they know, and for the culprit the exact condition that cracks them. Routing, accusations, evidence matching and scoring are plain deterministic code, so every mystery is fair and solvable and the model can never pick a different culprit. Replies stream token by token from `gpt-oss-120b` on Groq. The culprit emits a hidden `[[CRACKED]]` marker that is stripped from the audio.
- **Interruptions.** When the caller talks over someone, the in-flight generation is aborted and that character's memory is trimmed to what the caller actually heard. The verdict is sent with `interruptible: false` and `preemptible: false`, and input is ignored while it plays.
- **Browser play.** A TwiML App points at the same `/voice` webhook; the Worker signs short-lived Voice access tokens (HS256 JWT, WebCrypto), so the browser and the phone share one code path.
- **Security.** `X-Twilio-Signature` is validated with HMAC-SHA1 and a constant-time compare. Test-only routes need a bearer key and are off without it.
- **Tested over real calls.** A "robot detective" (headless Chromium, a fake microphone fed with a scripted voice, and keypad clicks) plays every case through Twilio, records the call, and must solve it. All seven cases pass. The demo video is one of those recorded calls.

## Challenges we ran into

- **Callers name other suspects all the time** while interrogating ("Leo says you left the bar"), so the line only switches on short, explicit requests, not on any mention.
- **Speech-to-text splits long sentences.** "Sergeant, it was June Pell. The scanner logged her badge at twelve ten..." often arrives as two turns, and the second half used to interrupt the verdict, so the player never heard their score. The verdict is now non-interruptible, and input during it is ignored.
- **Past tense from STT.** "I accuse June" sometimes comes back as "I accused June"; the router now accepts both.
- **The model imitating the switchboard.** Fixed lines like "Patching you through to..." were kept in the sergeant's chat history and the model started saying them itself. Switchboard lines now stay out of the history.
- **Testing without a phone.** The account (created outside the US) can't place outbound calls to +1 numbers (error 21216), and a Twilio SIP domain only reaches registered users. Browser play solved both: it became the test harness and a feature for international judges.

## Accomplishments that we're proud of

- A complete, fair mystery you can solve in a few minutes with nothing but your voice.
- Seven hand-written cases, each solved end to end over real Twilio calls by the robot detective.
- Barge-in that feels natural: cut off the briefing, cut off a suspect, but never the verdict.
- 20 automated tests, including full simulated calls.

## What we learned

On the phone, turn-taking and interruptions matter more than clever prompts. Deterministic call control plus a streaming LLM for the dialogue is a good split: the story stays fair, and the characters still feel alive.

## What's next for Alibi Line

More cases (including community-written ones), partner calls where two detectives work a case together, and callbacks when a suspect "remembers something" later that night.

---

## Testing instructions (for judges)

1. Call **+1 979 612 2923**, or open **https://alibi-line.sherifdd.workers.dev** and press **Play in your browser** (allow the microphone).
2. Listen to the briefing (or talk over it). Say a suspect's name, or press 1, 2 or 3, to be patched through. Ask them anything.
3. Press 0 to return to the desk and say "It was ___, because ___."
4. The case changes at midnight UTC. Every case is solvable from what the suspects say.

## New & existing

New. Started on December 8, 2026, during the submission period.

## AI tools disclosure

Built with Claude (Anthropic) through Claude Code, which wrote most of the code, the cases, the test harness and the video tooling, under the author's direction. In the game itself, `gpt-oss-120b` on Groq performs the characters.
