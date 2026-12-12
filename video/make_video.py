"""
Builds the Alibi Line demo video (< 3 minutes) from a real recorded call.

Inputs (made by tools/robot_browser.py demo + video/transcribe.py):
  build/demo-call.mp3   Twilio dual-channel recording (left caller, right game)
  build/timeline.json   word-timed transcript per channel, game lines tagged with the speaker
  build/page.webm       the real page in the browser while the call was placed

Only the robot caller's own scripted waiting is shortened. Every gap between the end of the
caller's line and the game's reply is kept as recorded, so the latency shown is real.

  ~/vid/bin/python video/make_video.py   ->  video/alibi-line-demo.mp4
"""
import asyncio, html, json, os, re, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
B = os.path.join(HERE, "build")
NARRATOR = "en-US-AndrewNeural"
W, H = 1280, 720
PHONE = "+1 979 612 2923"

NARRATION = [
    ("title", "This is Alibi Line, a murder mystery hotline. You call in, interrogate the suspects yourself, "
              "out loud, and name the culprit before the trail goes cold."),
    ("pitch", "A new hand-written case every midnight. Any phone works, and anyone, anywhere, can play in the browser. "
              "Here is a real call, start to finish. The detective is a scripted test voice; everyone else is live."),
    ("arch", "How it works. The call reaches a Twilio number, and Conversation Relay handles speech both ways, streaming "
             "text to a Cloudflare Worker over a websocket. Plain code does the routing: say a name or press a key, and the "
             "Worker switches the line and the voice in the same turn. The language model only plays the characters, "
             "streamed token by token, and any of them can be cut off mid-sentence."),
    ("craft", "Every case has a fixed truth. Suspects hide innocent secrets, and the culprit only cracks when you confront "
              "them with the right contradiction, so the mystery stays fair. Scores, streaks and a daily leaderboard "
              "bring detectives back."),
    ("end", "Alibi Line. Call plus one, nine seven nine, six one two, two nine two three, or play in your browser."),
]

# Speech-to-text slips in the captions (the audio itself is untouched).
FIXES = [(r"\bKnight Desk\b", "Night Desk"), (r"\bHan\b", "hon"), (r"\bHank Body\b", "Hank Bodie"),
         (r"\b1210\b", "12:10"), (r"\b115\b", "1:15"), (r"\b145\b", "1:45"), (r"judging it two", "judging at two"),
         (r"^through to Marco\.", "Put me through to Marco."), (r"Tonight's Case", "Tonight's case"),
         (r"Volunteer Badge Scanner", "volunteer badge scanner"), (r"For Heaven's", "For heaven's"),
         (r"twelve hundred points", "1,200 points"), (r"Rank, Chief", "Rank: Chief")]

PEOPLE = {
    "Sgt. Dot Malone": ("Sergeant Dot Malone", "Night desk, Alibi Line", "Chirp3-HD Kore", "#f2b134"),
    "Marco Reyes": ("Marco Reyes", "Teenage volunteer, gate scanner", "Chirp3-HD Puck", "#6fb3d9"),
    "June Pell": ("June Pell", "Pie judge", "Chirp3-HD Leda", "#d97aa6"),
    "Detective": ("You, the detective", "Calling from the browser", "", "#e8dcc2"),
}


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, stdin=subprocess.DEVNULL, **kw)


def dur(path):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path],
              capture_output=True, text=True).stdout.strip()
    return float(out)


def tts():
    d = {}
    for key, text in NARRATION:
        mp3 = os.path.join(B, f"n_{key}.mp3")
        if not os.path.exists(mp3):
            run([os.path.expanduser("~/vid/bin/edge-tts"), "--voice", NARRATOR, "--rate", "+6%", "--text", text,
                 "--write-media", mp3])
        d[key] = dur(mp3)
    return d


# ------------------------------------------------------------------ the call edit

def load_timeline():
    tl = json.load(open(os.path.join(B, "timeline.json")))
    tl = [x for x in tl if not (x["who"] != "Detective" and x["end"] - x["start"] < 0.7 and len(x["text"]) < 6)]
    for x in tl:
        t = x["text"]
        for a, b in FIXES:
            t = re.sub(a, b, t)
        x["text"] = t
    return tl


def keep_ranges(tl, start=0.6, end=None):
    """Spans of the recording to keep. Silence before a caller line or a key press is the robot
    waiting on its script: cut to 0.6 s. Every other gap is kept as recorded."""
    end = end or max(x["end"] for x in tl) + 0.8
    events = sorted(tl, key=lambda x: x["start"])
    cuts = []
    for prev, nxt in zip(events, events[1:]):
        gap_start = max(p["end"] for p in events if p["start"] <= prev["start"])
        if nxt["start"] - gap_start > 1.2 and (nxt["who"] == "Detective" or nxt["text"].startswith("Patching") or
                                              nxt["text"].startswith("Back at the desk")):
            # leave room for the key press before a patch-through
            lead = 1.4 if nxt["who"] != "Detective" else 0.6
            if nxt["start"] - gap_start > lead + 0.6:
                cuts.append((gap_start + 0.6, nxt["start"] - lead))
    cuts += EXTRA_CUTS
    cuts.sort()
    keep, t = [], start
    for a, b in cuts:
        if a > t:
            keep.append((t, a))
        t = max(t, b)
    keep.append((t, end))
    return keep


EXTRA_CUTS = []  # filled in main(): the middle of the verdict, marked on screen


def remap(keep):
    def f(t):
        acc = 0.0
        for a, b in keep:
            if t < a:
                return acc
            if t <= b:
                return acc + t - a
            acc += b - a
        return acc
    return f


def edit_audio(keep, out):
    parts = "".join(f"[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.04,afade=t=out:st={b - a - 0.05:.3f}:d=0.05[p{i}];"
                    for i, (a, b) in enumerate(keep))
    cat = "".join(f"[p{i}]" for i in range(len(keep))) + f"concat=n={len(keep)}:v=0:a=1,pan=mono|c0=0.5*c0+0.5*c1,loudnorm=I=-16[o]"
    run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", os.path.join(B, "demo-call.mp3"),
         "-filter_complex", parts + cat, "-map", "[o]", "-ar", "44100", out])


# ------------------------------------------------------------------ pages

CSS = """
*{box-sizing:border-box;margin:0}
body{width:1280px;height:720px;overflow:hidden;background:radial-gradient(1100px 600px at 75% -10%,#2a2016 0%,#0f0d0b 62%);
color:#f3ead7;font-family:Georgia,'DejaVu Serif',serif}
.mono{font-family:'DejaVu Sans Mono',Consolas,monospace}
.tag{letter-spacing:.32em;text-transform:uppercase;font:600 15px 'DejaVu Sans Mono',monospace;color:#f2b134}
.fade{opacity:0;animation:fi .7s ease forwards}
@keyframes fi{to{opacity:1}}
"""


def page(body, extra_css="", script=""):
    return f"<!DOCTYPE html><html><head><meta charset='utf-8'><style>{CSS}{extra_css}</style></head><body>{body}<script>{script}</script></body></html>"


def title_page():
    return page(f"""
<div style="position:absolute;left:110px;top:150px">
  <div class="tag fade">Twilio Voice AI Hackathon · Track 2 · Voice-First NPC</div>
  <div class="fade" style="font-size:118px;line-height:1;margin:26px 0 18px;letter-spacing:-2px;animation-delay:.3s">Alibi Line</div>
  <div class="fade" style="font-size:30px;color:#cfc3a8;max-width:900px;animation-delay:.8s">A murder-mystery hotline. Interrogate the suspects by voice. Name the culprit.</div>
  <div class="fade mono" style="margin-top:46px;font-size:46px;color:#f2b134;font-weight:700;animation-delay:1.4s">{PHONE}</div>
</div>""")


def arch_page():
    box = lambda x, y, w, h, t, s, c="#3a2f22", d=0: (
        f"<div class='fade' style='position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;border:2px solid {c};border-radius:14px;"
        f"background:#1a1612;padding:16px 18px;animation-delay:{d}s'><div style='font-size:25px;margin-bottom:8px'>{t}</div>"
        f"<div style='font:16px/1.45 DejaVu Sans,sans-serif;color:#b9ad94'>{s}</div></div>")
    arrow = lambda x, y, w, label, d: (
        f"<div class='fade' style='position:absolute;left:{x}px;top:{y}px;width:{w}px;animation-delay:{d}s'>"
        f"<div style='height:3px;background:#f2b134'></div><div style='position:absolute;right:-2px;top:-7px;border-left:14px solid #f2b134;"
        f"border-top:8px solid transparent;border-bottom:8px solid transparent'></div>"
        f"<div class='mono' style='font-size:13px;color:#f2b134;margin-top:8px;text-align:center'>{label}</div></div>")
    return page(f"""
<div class="tag" style="position:absolute;left:70px;top:48px">How it works</div>
{box(60,160,230,160,"Caller","Any phone, or the browser (Twilio Voice SDK)",d=0)}
{arrow(298,238,72,"voice",.5)}
{box(380,130,300,220,"Twilio","Phone number + Conversation Relay: speech-to-text, Google Chirp3-HD voices, barge-in, DTMF","#f2b134",.8)}
{arrow(688,238,72,"websocket",1.3)}
{box(770,90,450,330,"Cloudflare Worker","<b style='color:#f3ead7'>Router</b> (plain code): names, keys, accusations, clue matching<br><br><b style='color:#f3ead7'>Call session</b>: who is on the line, voice per character, cracks, score<br><br><b style='color:#f3ead7'>KV</b>: streaks + daily leaderboard",d=1.6)}
{box(770,470,450,150,"LLM (Groq, streamed)","Performs one character at a time from a hand-written case file. Never decides the outcome.",d=2.4)}
<div class='fade' style='position:absolute;left:990px;top:424px;width:3px;height:44px;background:#f2b134;animation-delay:2.2s'></div>
<div class='fade' style='position:absolute;left:60px;top:470px;width:620px;font:20px/1.6 DejaVu Sans,sans-serif;color:#cfc3a8;animation-delay:3s'>
Voice switches with a ConversationRelay <span class=mono style='color:#f2b134'>language</span> message, in the same turn as the routing.<br>
Replies stream token by token; the verdict is sent as not interruptible.</div>
""")


def craft_page():
    rows = [("A fixed truth", "7 hand-written cases, each with one culprit, clues, and a solution the sergeant reads out."),
            ("Innocent secrets", "Every suspect lies about something embarrassing, so a lie alone proves nothing."),
            ("Fair cracks", "The culprit only breaks on the right contradiction. Vague accusations get denied."),
            ("Come back tomorrow", "Points for fewer questions and faster solves, streaks, a daily leaderboard."),
            ("Tested end to end", "A robot detective plays every case over a real call and must solve it.")]
    items = "".join(f"<div class='fade' style='display:flex;gap:26px;margin:0 0 26px;animation-delay:{.4 + i * .55}s'>"
                    f"<div style='width:300px;font-size:28px;color:#f2b134'>{a}</div>"
                    f"<div style='flex:1;font:22px/1.45 DejaVu Sans,sans-serif;color:#d8ccb2'>{b}</div></div>" for i, (a, b) in enumerate(rows))
    return page(f"<div style='position:absolute;left:90px;top:70px;right:90px'><div class='tag' style='margin-bottom:46px'>Designed as a game</div>{items}</div>")


def end_page():
    return page(f"""
<div style="position:absolute;left:0;right:0;top:170px;text-align:center">
  <div class="fade" style="font-size:96px;letter-spacing:-2px">Alibi Line</div>
  <div class="fade mono" style="font-size:54px;color:#f2b134;font-weight:700;margin:30px 0 22px;animation-delay:.5s">{PHONE}</div>
  <div class="fade" style="font:24px DejaVu Sans,sans-serif;color:#cfc3a8;animation-delay:1s">or play in the browser · alibi-line.sherifdd.workers.dev</div>
  <div class="fade mono" style="font-size:18px;color:#7d735f;margin-top:40px;animation-delay:1.5s">github.com/sherifdd12/alibi-line · MIT</div>
</div>""")


def call_page(lines, keys, badges, total, cut_marks):
    people = json.dumps(PEOPLE)
    data = json.dumps({"lines": lines, "keys": keys, "badges": badges, "total": total, "cuts": cut_marks})
    css = """
#left{position:absolute;left:40px;top:40px;width:400px;bottom:40px}
#case{font-size:15px;color:#b9ad94}
#card{margin-top:22px;background:#1a1612;border:2px solid #3a2f22;border-radius:18px;padding:26px;height:330px;transition:border-color .3s}
#av{width:110px;height:110px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:46px;color:#0f0d0b;transition:background .3s}
#nm{font-size:31px;margin-top:20px} #rl{font:17px DejaVu Sans,sans-serif;color:#b9ad94;margin-top:6px}
#vc{font:14px 'DejaVu Sans Mono',monospace;color:#7d735f;margin-top:16px}
#wave{display:flex;gap:5px;height:40px;align-items:flex-end;margin-top:20px}
#wave i{display:block;width:9px;background:#f2b134;border-radius:3px;height:4px;transition:height .12s}
#pad{display:flex;gap:10px;margin-top:22px}
#pad b{font:600 22px 'DejaVu Sans Mono',monospace;border:1px solid #5a4630;border-radius:10px;padding:10px 0;width:62px;text-align:center;background:#2a2016;transition:all .15s}
#pad b.hit{background:#f2b134;color:#1a1209;transform:scale(1.12)}
#clock{font:15px 'DejaVu Sans Mono',monospace;color:#7d735f;margin-top:18px}
#right{position:absolute;left:480px;right:40px;top:40px;bottom:120px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end}
.ln{max-width:88%;margin:7px 0;padding:12px 17px;border-radius:14px;font:21px/1.4 DejaVu Sans,sans-serif;background:#1d1813;border-left:4px solid var(--c)}
.ln.me{align-self:flex-end;background:#2a2218;border-left:none;border-right:4px solid #e8dcc2}
.ln small{display:block;font:12px 'DejaVu Sans Mono',monospace;color:var(--c);letter-spacing:.12em;text-transform:uppercase;margin-bottom:4px}
.ln .w{opacity:.28;transition:opacity .15s} .ln .w.on{opacity:1}
.ln.cut{opacity:.55} .ln.cut:after{content:' — cut off';color:#d2483c;font-size:15px}
#badge{position:absolute;left:480px;bottom:40px;right:40px;height:60px;display:flex;align-items:center;gap:14px;opacity:0;transition:opacity .4s}
#badge.on{opacity:1}
#badge span{font:600 13px 'DejaVu Sans Mono',monospace;letter-spacing:.2em;color:#0f0d0b;background:#f2b134;padding:7px 11px;border-radius:6px}
#badge em{font:italic 22px Georgia,serif;color:#f3ead7}
#cutmark{position:absolute;right:46px;top:46px;font:13px 'DejaVu Sans Mono',monospace;color:#d2483c;opacity:0;transition:opacity .3s}
"""
    body = """
<div id="left"><div class="tag">Live call · real audio</div><div id="case">Case: The Blue Ribbon Swap</div>
<div id="card"><div id="av"></div><div id="nm"></div><div id="rl"></div><div id="vc"></div><div id="wave"></div></div>
<div id="pad"><b data-k="1">1</b><b data-k="2">2</b><b data-k="3">3</b><b data-k="0">0</b></div><div id="clock"></div></div>
<div id="right"></div><div id="badge"><span></span><em></em></div><div id="cutmark">✂ edited: shortened</div>"""
    script = f"""
const P={people}, D={data};
const right=document.getElementById('right'), wave=document.getElementById('wave');
for(let i=0;i<18;i++) wave.appendChild(document.createElement('i'));
const els=D.lines.map(l=>{{const d=document.createElement('div');const p=P[l.who];d.className='ln'+(l.who==='Detective'?' me':'');
 d.style.setProperty('--c',p[3]);d.innerHTML='<small>'+p[0]+'</small>'+l.words.map(w=>'<span class=w>'+w.w.replace(/</g,'')+'</span>').join('');
 d.style.display='none';right.appendChild(d);return d;}});
let speaker=null;
function setSpeaker(who){{if(who===speaker)return;speaker=who;const p=P[who];
 const av=document.getElementById('av');av.style.background=p[3];av.textContent=p[0].split(' ').filter(x=>x[0]===x[0].toUpperCase()).map(x=>x[0]).join('').slice(0,2);
 document.getElementById('nm').textContent=p[0];document.getElementById('rl').textContent=p[1];
 document.getElementById('vc').textContent=p[2]?('voice · '+p[2]):'';document.getElementById('card').style.borderColor=p[3];}}
setSpeaker('Sgt. Dot Malone');
const t0=performance.now();window.started=Date.now();
function frame(){{const t=(performance.now()-t0)/1000;let talking=false,lastGame=null;
 D.lines.forEach((l,i)=>{{const e=els[i];if(t>=l.start){{e.style.display='';
   e.querySelectorAll('.w').forEach((s,j)=>{{if(t>=l.words[j].s)s.classList.add('on')}});
   if(l.cut&&t>l.end)e.classList.add('cut');
   if(l.who!=='Detective'&&t<=l.end+0.25){{talking=true;lastGame=l.who}}
   if(l.who!=='Detective'&&t>=l.start)lastGame=lastGame||null;}}}});
 const cur=D.lines.filter(l=>l.who!=='Detective'&&t>=l.start).pop(); if(cur)setSpeaker(cur.who);
 wave.querySelectorAll('i').forEach((b,i)=>{{b.style.height=talking?(6+Math.abs(Math.sin(t*9+i*1.7)*Math.cos(t*4+i))*34)+'px':'4px'}});
 document.querySelectorAll('#pad b').forEach(b=>{{const on=D.keys.some(k=>k.k===b.dataset.k&&t>=k.t&&t<k.t+0.6);b.classList.toggle('hit',on)}});
 const bd=D.badges.filter(b=>t>=b.t&&t<b.t+b.d).pop(),be=document.getElementById('badge');
 if(bd){{be.querySelector('span').textContent=bd.k;be.querySelector('em').textContent=bd.text;be.classList.add('on')}}else be.classList.remove('on');
 document.getElementById('cutmark').style.opacity=D.cuts.some(c=>t>=c-0.2&&t<c+2.2)?1:0;
 const s=Math.floor(t);document.getElementById('clock').textContent='call  '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
 if(t<D.total+1)requestAnimationFrame(frame);}}
requestAnimationFrame(frame);"""
    return page(body, css, script)


# ------------------------------------------------------------------ recording

async def record(name, html_text, seconds):
    from playwright.async_api import async_playwright
    path = os.path.join(B, f"pg_{name}.html")
    open(path, "w", encoding="utf8").write(html_text)
    vdir = os.path.join(B, f"v_{name}")
    os.makedirs(vdir, exist_ok=True)
    for f in os.listdir(vdir):
        os.remove(os.path.join(vdir, f))
    async with async_playwright() as p:
        br = await p.chromium.launch()
        ctx = await br.new_context(viewport={"width": W, "height": H}, record_video_dir=vdir,
                                   record_video_size={"width": W, "height": H})
        pg = await ctx.new_page()
        t_open = asyncio.get_event_loop().time()
        await pg.goto("file://" + path)
        lead = asyncio.get_event_loop().time() - t_open
        await pg.wait_for_timeout(int(seconds * 1000) + 600)
        await ctx.close()
        await br.close()
    raw = os.path.join(vdir, os.listdir(vdir)[0])
    out = os.path.join(B, f"s_{name}.mp4")
    run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-ss", f"{lead + 0.15:.2f}", "-i", raw, "-t", f"{seconds:.2f}",
         "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-an", out])
    return out


def page_clip(seconds):
    """The real page: Play in your browser, connecting, keypad. Case card cropped (it shows the day's case)."""
    out = os.path.join(B, "s_page.mp4")
    run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-ss", "0.3", "-i", os.path.join(B, "page.webm"), "-t", f"{seconds:.2f}",
         "-vf", "crop=1280:560:0:0,pad=1280:720:0:50:color=0x0f0d0b,"
                "drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='the real page, placing the call shown next':fontcolor=0xb9ad94:fontsize=20:x=(w-tw)/2:y=650,"
                "fps=30,format=yuv420p",
         "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-an", out])
    return out


def main():
    d = tts()
    tl = load_timeline()
    # Shorten the verdict's recap (keep its first and last lines), marked on screen.
    v = [x for x in tl if x["who"] != "Detective" and "red pickup" in x["text"]]
    r = [x for x in tl if "points" in x["text"]]
    if v and r:
        EXTRA_CUTS.append((v[0]["start"] - 0.3, r[0]["start"] - 0.35))
    last = [x for x in tl if x["text"].startswith("Rank")]
    end = last[0]["end"] + 0.9 if last else None
    keep = keep_ranges(tl, end=end)
    f = remap(keep)
    call_wav = os.path.join(B, "call_edit.wav")
    edit_audio(keep, call_wav)
    call_len = dur(call_wav)

    lines = []
    for x in tl:
        if end and x["start"] >= end:
            continue
        if any(a <= x["start"] < b for a, b in EXTRA_CUTS):
            continue
        lines.append({"who": x["who"], "start": round(f(x["start"]), 2), "end": round(f(x["end"]), 2),
                      "words": [{"w": w["w"], "s": round(f(w["s"]), 2)} for w in x["words"]] or [{"w": x["text"], "s": round(f(x["start"]), 2)}]})
    for l, x in zip(lines, [x for x in tl if not (end and x["start"] >= end) and not any(a <= x["start"] < b for a, b in EXTRA_CUTS)]):
        if x["who"] != "Detective":
            # Cut off = the caller starts talking during this line and the game then goes quiet
            # (a line that carries on, like the protected verdict, is not cut off).
            over = [c for c in tl if c["who"] == "Detective" and x["start"] < c["start"] < x["end"] - 0.3]
            after = [g for g in tl if g["who"] != "Detective" and x["end"] <= g["start"]]
            if over and (not after or min(g["start"] for g in after) > x["end"] + 1.0):
                l["cut"] = True
        # caption text after fixes, re-split into words (keeps word timing by position)
        ws = x["text"].split()
        if len(ws) == len(l["words"]):
            for w, t in zip(l["words"], ws):
                w["w"] = " " + t
        elif ws:  # the fix changed the word count: spread the corrected words over the line
            a, b = l["start"], max(l["end"], l["start"] + 0.3)
            l["words"] = [{"w": " " + t, "s": round(a + (b - a) * i / len(ws), 2)} for i, t in enumerate(ws)]

    def at(pred, dt=0.0):
        m = [l for l in lines if pred(l)]
        return round(m[0]["start"] + dt, 2) if m else None

    keys = [{"k": "2", "t": at(lambda l: "through to June" in "".join(w["w"] for w in l["words"]), -1.0)},
            {"k": "0", "t": at(lambda l: "Back at the desk" in "".join(w["w"] for w in l["words"]), -1.0)}]
    keys = [k for k in keys if k["t"] is not None]
    text = lambda l: "".join(w["w"] for w in l["words"])
    badges = [
        {"k": "BARGE-IN", "text": "The caller talks over the briefing. It stops.", "t": at(lambda l: l["who"] == "Detective"), "d": 3.2},
        {"k": "ROUTING", "text": "A spoken name patches the call through, with a new voice.", "t": at(lambda l: "through to Marco" in text(l)) and at(lambda l: "through to Marco" in text(l), 1.6), "d": 3.6},
        {"k": "KEYPAD", "text": "Or press a number.", "t": keys[0]["t"] if keys else None, "d": 2.6},
        {"k": "INTERRUPTED", "text": "Cut off mid-alibi with the evidence.", "t": at(lambda l: l["who"] == "Detective" and "Hold on" in text(l), 0.6), "d": 3.4},
        {"k": "CRACKED", "text": "The right contradiction breaks the culprit.", "t": at(lambda l: "heaven" in text(l)), "d": 4.0},
        {"k": "VERDICT", "text": "Sent as not interruptible: the rest of the accusation can't cut it off.", "t": at(lambda l: "That's it" in text(l) or "crook" in text(l)), "d": 4.2},
    ]
    badges = [b for b in badges if b["t"] is not None]
    cut_marks = [round(f(a), 2) for a, _ in EXTRA_CUTS]

    plan = [("title", title_page(), d["title"] + 0.8),
            ("pitch", None, d["pitch"] + 0.6),
            ("call", call_page(lines, keys, badges, call_len, cut_marks), call_len + 0.4),
            ("arch", arch_page(), d["arch"] + 0.8),
            ("craft", craft_page(), d["craft"] + 0.8),
            ("end", end_page(), d["end"] + 1.5)]
    clips, starts, t = [], {}, 0.0
    for name, htm, secs in plan:
        starts[name] = t
        clips.append(page_clip(secs) if name == "pitch" else asyncio.run(record(name, htm, secs)))
        t += secs
    total = t
    print("scenes:", {k: round(v, 1) for k, v in starts.items()}, "total", round(total, 1))

    lst = os.path.join(B, "clips.txt")
    open(lst, "w").write("".join(f"file '{c}'\n" for c in clips))
    video = os.path.join(B, "video_only.mp4")
    run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", video])

    inputs, mix = ["-i", video], []
    audio = [(os.path.join(B, f"n_{k}.mp3"), starts[k] + 0.3) for k, _ in NARRATION] + [(call_wav, starts["call"] + 0.2)]
    for i, (a, st) in enumerate(audio, start=1):
        inputs += ["-i", a]
        mix.append(f"[{i}:a]adelay={int(st * 1000)}|{int(st * 1000)}[a{i}]")
    n = len(audio)
    fc = ";".join(mix) + ";" + "".join(f"[a{i}]" for i in range(1, n + 1)) + f"amix=inputs={n}:normalize=0[m]"
    out = os.path.join(HERE, "alibi-line-demo.mp4")
    run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", *inputs, "-filter_complex", fc, "-map", "0:v", "-map", "[m]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-t", f"{total:.2f}", out])
    print("wrote", out, round(dur(out), 1), "s")


main()
