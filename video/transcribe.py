"""Transcribe the two channels of the demo call (left = caller, right = the game) with word
timestamps, and pair each game utterance with the speaker from the Worker's dialogue log.

  ~/vid/bin/python video/transcribe.py      -> video/build/timeline.json
"""
import difflib, json, os, re, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
B = os.path.join(HERE, "build")
CALL = os.path.join(B, "demo-call.mp3")


def channel(i):
    out = os.path.join(B, f"ch{i}.wav")
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", CALL, "-af", f"pan=mono|c0=c{i}",
                    "-ar", "16000", out], check=True)
    return out


def transcribe(path, model):
    import wave, numpy as np
    with wave.open(path) as w:
        audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    segs, _ = model.transcribe(audio, word_timestamps=True, vad_filter=True, beam_size=5)
    out = []
    for s in segs:
        words = [{"w": w.word, "s": round(w.start, 2), "e": round(w.end, 2)} for w in (s.words or [])]
        out.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip(), "words": words})
    return out


def log_lines():
    """Replies (<<) and caller turns (>>) from wrangler tail --format json, in order."""
    raw = open(os.path.join(B, "tail.jsonl"), encoding="utf8").read()
    dec, i, lines = json.JSONDecoder(), 0, []
    while True:
        m = re.compile(r"\S").search(raw, i)
        if not m:
            break
        obj, i = dec.raw_decode(raw, m.start())
        for g in obj.get("logs", []):
            lines.append(" ".join(map(str, g["message"])))
    return lines


def speakers(lines):
    """Who said each reply line: the sergeant until patched through, then that suspect."""
    who, out = "Sgt. Dot Malone", []
    for l in lines:
        if not l.startswith("<< ") or "[language]" in l:
            continue
        t = l[3:]
        m = re.match(r"Patching you through to (.+?)\.$", t)
        if m:
            out.append(("Sgt. Dot Malone", t)); who = m.group(1); continue
        if t.startswith("Back at the desk"):
            who = "Sgt. Dot Malone"
        out.append((who, t))
    return out


def main():
    from faster_whisper import WhisperModel
    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    caller = transcribe(channel(0), model)
    game = transcribe(channel(1), model)
    replies = speakers(log_lines())
    # Walk the game's utterances and the log's replies in step: each utterance belongs to the
    # current reply or one of the next few. Before the first match it is the sergeant's greeting.
    ptr = 0
    for g in game:
        best, score = None, 0.0
        for k in range(ptr, min(ptr + 4, len(replies))):
            t = replies[k][1].lower()
            r = difflib.SequenceMatcher(None, g["text"].lower(), t).ratio()
            if g["text"].lower().strip(" .,?!")[:25] in t:
                r = max(r, 0.95)
            if r > score:
                best, score = k, r
        if best is not None and score > 0.5:
            ptr = best
            g["who"] = replies[best][0]
        else:
            g["who"] = replies[ptr][0] if ptr else "Sgt. Dot Malone"
    # The caller's channel comes back as long runs: split it into lines at pauses.
    words = [w for c in caller for w in c["words"]]
    caller, cur = [], []
    for w in words:
        if cur and w["s"] - cur[-1]["e"] > 1.0:
            caller.append(cur); cur = []
        cur.append(w)
    if cur:
        caller.append(cur)
    caller = [{"start": c[0]["s"], "end": c[-1]["e"], "text": "".join(x["w"] for x in c).strip(), "words": c} for c in caller]
    for c in caller:
        c["who"] = "Detective"
    tl = sorted(caller + game, key=lambda x: x["start"])
    json.dump(tl, open(os.path.join(B, "timeline.json"), "w"), indent=1)
    for x in tl:
        print(f'{x["start"]:7.2f}-{x["end"]:7.2f}  {x["who"]:<16} {x["text"]}')


main()
