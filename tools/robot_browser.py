"""Test call without a phone: a headless Chromium opens the game page, presses "Play in your
browser", and a scripted detective speaks through a fake microphone (a WAV built with edge-tts)
and presses the keypad on cue. The call is recorded by Twilio and the mp3 is saved.

  python tools/robot_browser.py [case id] [out.mp3]        (needs: playwright, edge-tts, ffmpeg)

Reads TEST_CALL_KEY from .secrets.env. Cost: a few US cents per run.
"""
import asyncio, json, os, re, subprocess, sys, tempfile, time, urllib.request

BASE = os.environ.get("ALIBI_URL", "https://alibi-line.sherifdd.workers.dev")
KEY = re.search(r"^TEST_CALL_KEY=(.+)$", open(".secrets.env").read(), re.M).group(1).strip()
VOICE = "en-US-GuyNeural"

# One scripted playthrough per case: ask the witness who holds a clue, confront the culprit
# with it, go back to the desk and accuse. (seconds after connect, action, text/digit)
def plan(witness, question, culprit, alibi_q, confront, accuse):
    return [(42, "key", witness), (50, "say", question), (70, "key", culprit), (78, "say", alibi_q),
            (96, "say", confront), (116, "key", "0"), (122, "say", accuse), (160, "end", "")]

SCRIPTS = {
    "pie": plan("3", "Marco, who came in through the volunteer gate around noon?",
                "2", "June, what time did you get to the fair today?",
                "The gate scanner logged your badge at twelve ten. You were here early.",
                "Sergeant, I accuse June Pell. The scanner logged her badge at twelve ten, so her flight story is a lie."),
    "violin": plan("2", "Leo, did you see anything out back around nine twenty? Be straight with me.",
                   "3", "Felix, where were you between nine ten and nine thirty?",
                   "Someone in a grey staff coat put a long black case in the trunk of your silver sedan.",
                   "Sergeant, it was Felix Arden. A grey staff coat carried the violin case to his silver sedan."),
    "radio": plan("2", "Owen, what did you hear downstairs around one oh five?",
                  "3", "Carl, do you know the combination to that safe?",
                  "Owen heard the safe beep open at one oh five, and you were alone in the control room.",
                  "Sergeant, I accuse Carl Dunn. Owen heard the safe beeps at one oh five when only Carl was in the control room."),
    "museum": plan("2", "Danny, what does the alarm log say about the Egypt gallery?",
                   "1", "Professor, where were you at ten forty?",
                   "The alarm log shows your own code switched off the gallery alarm at ten forty.",
                   "Sergeant, it was Professor Iris Wendt. The alarm log shows her own code switched the alarm off at ten forty."),
    "bakery": plan("1", "Rosa, what did you see behind the shop when you got in at seven?",
                   "3", "Tobias, where were you last night?",
                   "Your van was behind the shop at seven without any snow on it. You were not snowed in.",
                   "Sergeant, I accuse Tobias Kent. His van was clear of snow behind the shop, so he came after the snow stopped."),
    "kennel": plan("1", "Pearl, what did you see from your trailer window this morning?",
                   "2", "Doctor, where were you at six forty this morning?",
                   "Your green Kline Veterinary station wagon left the lot at six forty with a blanket on the back seat.",
                   "Sergeant, it was Doctor Amos Kline. His station wagon left the lot at six forty with Duchess under a blanket."),
    "wedding": plan("2", "Antoine, did you see the DJ booth during the first dance?",
                    "1", "Victor, did you leave your booth during the first dance?",
                    "Your booth was empty at eight ten. The first dance was a twelve minute pre-mixed track.",
                    "Sergeant, I accuse Victor Lane. His booth was empty during the first dance, a twelve minute pre-mixed track."),
    # For the demo video: cut in over the briefing to ask for Marco by voice, key to June,
    # cut her off with the evidence, then accuse.
    "demo": [(27, "say", "Put me through to Marco."), (37, "say", "Marco, who came in through the volunteer gate around noon?"),
             (52, "key", "2"), (59, "say", "June, what time did you get to the fair today?"),
             (67, "say", "Hold on, June. The gate scanner logged your badge at twelve ten."),
             (87, "key", "0"),
             (92, "say", "Sergeant, it was June Pell. The scanner logged her badge at twelve ten, so her flight story is a lie."),
             (138, "end", "")],
}
NAME = sys.argv[1] if len(sys.argv) > 1 else "pie"
CASE = {"demo": "pie"}.get(NAME, NAME)
SCRIPT = SCRIPTS[NAME]
OUT = sys.argv[2] if len(sys.argv) > 2 else f"robot-{NAME}.mp3"
VIDEO_DIR = os.environ.get("ROBOT_VIDEO_DIR")  # set to keep a video of the page during the call


def build_wav(tmp: str) -> str:
    inputs, filters = [], []
    for i, (t, kind, text) in enumerate([s for s in SCRIPT if s[1] == "say"]):
        mp3 = os.path.join(tmp, f"s{i}.mp3")
        for attempt in range(5):  # the free TTS service drops requests now and then
            if subprocess.run(["edge-tts", "--voice", VOICE, "--text", text, "--write-media", mp3], capture_output=True).returncode == 0:
                break
            time.sleep(2 + attempt * 2)
        else:
            raise RuntimeError("edge-tts failed: " + text)
        inputs += ["-i", mp3]
        filters.append(f"[{i}:a]adelay={t * 1000}|{t * 1000}[a{i}]")
    n = len(filters)
    mix = "".join(f"[a{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0,apad=whole_dur={SCRIPT[-1][0] + 5}[m]"
    wav = os.path.join(tmp, "robot.wav")
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters) + ";" + mix,
                    "-map", "[m]", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav], check=True)
    return wav


def api(path: str, method: str = "GET"):
    req = urllib.request.Request(BASE + path, method=method, headers={"authorization": f"Bearer {KEY}", "user-agent": "alibi-line-robot/1.0"})
    with urllib.request.urlopen(req) as r:
        data = r.read()
        return json.loads(data) if r.headers.get("content-type", "").startswith("application/json") else data


async def main():
    from playwright.async_api import async_playwright
    tmp = tempfile.mkdtemp()
    wav = build_wav(tmp)
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=[
            "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
            f"--use-file-for-fake-audio-capture={wav}%noloop", "--autoplay-policy=no-user-gesture-required"])
        ctx = await browser.new_context(permissions=["microphone"], viewport={"width": 1280, "height": 720},
                                        **({"record_video_dir": VIDEO_DIR, "record_video_size": {"width": 1280, "height": 720}} if VIDEO_DIR else {}))
        page = await ctx.new_page()
        page.on("console", lambda m: print("  [page]", m.text) if m.type in ("error", "warning") else None)
        await page.goto(BASE + "/")
        await page.evaluate("([c, k]) => { window.alibiTest = { testCase: c, testKey: k }; }", [CASE, KEY])
        t_click = time.time()
        await page.click("#go")
        await page.wait_for_function("window.alibiCall && window.alibiCall.status() === 'open'", timeout=30000)
        t0 = time.monotonic()
        sid = await page.evaluate("window.alibiCall.parameters.CallSid")
        print("connected", sid, f"click_to_open={time.time() - t_click:.2f}s")
        print("record:", api(f"/admin/record?sid={sid}", "POST"))
        for at, kind, text in SCRIPT:
            await asyncio.sleep(max(0, at - (time.monotonic() - t0)))
            if await page.evaluate("!window.alibiCall || window.alibiCall.status() === 'closed'"):
                print(f"{at:4}s call already ended"); break
            if kind == "key":
                await page.click(f'[data-d="{text}"]'); print(f"{at:4}s key {text}")
            elif kind == "say":
                print(f"{at:4}s says: {text}")
            else:
                await page.click("#end"); print(f"{at:4}s hang up")
        await asyncio.sleep(3)
        await browser.close()
    for _ in range(30):
        info = api(f"/admin/call?sid={sid}")
        if info.get("status") == "completed" and info.get("recordings"):
            break
        time.sleep(5)
    print("final:", {k: info.get(k) for k in ("status", "duration", "price", "recordings")})
    for a in info.get("alerts") or []:
        if a["for"] == sid: print("  alert", a["code"], a["text"][:160])
    if info.get("recordings"):
        open(OUT, "wb").write(api(f"/admin/call?sid={sid}&audio={info['recordings'][0]['sid']}"))
        print("saved", OUT)


asyncio.run(main())
