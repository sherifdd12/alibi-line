// Deterministic intent routing. Fast, free, and predictable on a phone line:
// the LLM is only used to *talk*, never to decide where the call goes.
import type { Case, Clue, Suspect } from "./cases";

export type Intent =
  | { kind: "desk" }
  | { kind: "connect"; suspect: Suspect }
  | { kind: "accuse"; suspect: Suspect; reason: string }
  | { kind: "repeat" }
  | { kind: "help" }
  | { kind: "goodbye" }
  | { kind: "talk" };

const DESK_WORDS = [
  "sergeant", "sarge", "dispatcher", "the desk", "back to the desk", "go back", "back to you",
  "malone", "hang up on", "end interview", "end the interview", "that's enough", "i'm done with",
];
const CONNECT_WORDS = [
  "talk to", "speak to", "speak with", "talk with", "put me through", "patch me", "connect me",
  "let me talk", "let me speak", "can i talk", "can i speak", "i want to talk", "i'd like to talk",
  "interview", "question", "get me", "call", "switch to", "next",
];
const ACCUSE_PATTERNS = [
  /\bi accuse\b/, /\baccused?\b/, /\baccusing\b/, /\bthe (killer|murderer)\b/, /\bis a lie\b/, /\barrest\b/, /\bdid it\b/, /\bit was\b/, /\bit's\b.*\bwho\b/,
  /\bthe (thief|culprit|guilty one)\b/, /\bguilty\b/, /\bi know who\b/, /\bdone it\b/, /\btook it\b/,
  /\bstole\b/, /\bswapped\b/, /\bis lying\b/, /\bwas lying\b/,
];

const QUESTION_LEAD =
  /^(?:(?:hey|wait|so|well|sergeant|sarge|malone|tell me|do you know)\s+)*(who|what|did|is|was|are|were|could|would|do|does|why|where|when|how)\b/i;

export function isQuestion(utterance: string): boolean {
  const raw = utterance.trim();
  if (raw.endsWith("?")) return true;
  const cleaned = raw.toLowerCase().replace(/^[^a-z0-9']+/, "").replace(/[,.:;!]+/g, " ").replace(/\s+/g, " ").trim();
  return QUESTION_LEAD.test(cleaned);
}

export function normalize(s: string): string {
  return ` ${s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

function hasWord(text: string, word: string): boolean {
  return text.includes(` ${word} `);
}

/** Suspects mentioned in an utterance, in order of first mention. */
export function mentionedSuspects(c: Case, utterance: string): Suspect[] {
  const t = normalize(utterance);
  const hits: { s: Suspect; at: number }[] = [];
  for (const s of c.suspects) {
    let best = -1;
    for (const a of s.aliases) {
      const at = t.indexOf(` ${a} `);
      if (at >= 0 && (best < 0 || at < best)) best = at;
    }
    if (best >= 0) hits.push({ s, at: best });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.s);
}

export function suspectByDigit(c: Case, digit: string): Suspect | undefined {
  return c.suspects.find((s) => s.digit === digit);
}

export function routeDigit(c: Case, digit: string): Intent {
  if (digit === "0" || digit === "*") return { kind: "desk" };
  if (digit === "#") return { kind: "repeat" };
  const s = suspectByDigit(c, digit);
  return s ? { kind: "connect", suspect: s } : { kind: "help" };
}

/**
 * @param current id of the suspect on the line, or null when talking to the sergeant
 */
export function routeSpeech(c: Case, utterance: string, current: string | null): Intent {
  const t = normalize(utterance);
  const named = mentionedSuspects(c, utterance);

  if (/\b(goodbye|bye bye|hang up now|i have to go|gotta go)\b/.test(t) && current === null) {
    return { kind: "goodbye" };
  }

  const question = isQuestion(utterance);

  // Accusations only count when made to the sergeant, and never for questions ("is Felix lying?").
  if (current === null && !question && named.length > 0 && ACCUSE_PATTERNS.some((p) => p.test(t))) {
    return { kind: "accuse", suspect: named[0]!, reason: utterance };
  }

  // On a suspect line only short commands go back to the desk, so "the desk clerk said..." stays in the interview.
  const short = t.trim().split(" ").length <= 8;
  if (((current === null && !question) || (current !== null && short)) && DESK_WORDS.some((w) => hasWord(t, w))) {
    return { kind: "desk" };
  }

  if (current === null) {
    if (/\b(repeat|say that again|again|what was the case|remind me)\b/.test(t)) return { kind: "repeat" };
    if (/\b(help|how does this work|what do i do|instructions)\b/.test(t)) return { kind: "help" };
    if (named.length > 0 && (!question || explicitConnect(utterance))) return { kind: "connect", suspect: named[0]! };
    return { kind: "talk" };
  }

  // On a suspect line: switching needs an explicit ask, because callers name
  // other suspects all the time while interrogating ("Leo says you left the bar").
  const other = named.find((s) => s.id !== current);
  if (other && CONNECT_WORDS.some((w) => t.includes(` ${w} `) || t.startsWith(` ${w}`))) {
    const words = t.trim().split(" ");
    // Short commands only ("let me talk to Leo"), not long accusations.
    if (words.length <= 9) return { kind: "connect", suspect: other };
  }
  return { kind: "talk" };
}

/** True when the caller plainly asks to be put through ("talk to Leo"), not just mentions someone. */
export function explicitConnect(utterance: string): boolean {
  const t = normalize(utterance);
  return CONNECT_WORDS.some((w) => t.includes(` ${w} `) || t.startsWith(` ${w}`));
}

/** Which clues a free-text reason covers. */
export function matchClues(c: Case, reason: string): Clue[] {
  const t = normalize(reason);
  return c.clues.filter((cl) =>
    cl.keywords.every((group) => group.some((k) => (k.includes(" ") ? t.includes(` ${k} `) : hasWord(t, k)))),
  );
}

export interface ScoreInput {
  correct: boolean;
  cluesMatched: number;
  questions: number;
  seconds: number;
  cracked: boolean;
}

/** Score for a solved case. 0 for a wrong accusation. */
export function score(i: ScoreInput): number {
  if (!i.correct || i.cluesMatched === 0) return 0;
  const base = 1000;
  const q = Math.max(0, i.questions - 4) * 25;
  const time = Math.max(0, i.seconds - 120) * 1;
  const bonus = (i.cluesMatched - 1) * 150 + (i.cracked ? 200 : 0);
  return Math.max(100, Math.round(base - q - time + bonus));
}

export function rankTitle(points: number): string {
  if (points >= 1200) return "Chief Inspector";
  if (points >= 900) return "Detective First Grade";
  if (points >= 600) return "Detective";
  if (points > 0) return "Rookie Detective";
  return "Desk Duty";
}
