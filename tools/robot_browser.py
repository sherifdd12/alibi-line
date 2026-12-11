"""Test call without a phone: a headless Chromium opens the game page, presses "Play in your
browser", and a scripted detective speaks through a fake microphone (a WAV built with edge-tts)
and presses the keypad on cue. The call is recorded by Twilio and the mp3 is saved.

  python tools/robot_browser.py [out.mp3]        (needs: playwright, edge-tts, ffmpeg)

Reads TEST_CALL_KEY from .secrets.env. Cost: a few US cents per run.
"""
import asyncio, json, os, re, subprocess, sys, tempfile, time, urllib.request

BASE = os.environ.get("ALIBI_URL", "https://alibi-line.sherifdd.workers.dev")
KEY = re.search(r"^TEST_CALL_KEY=(.+)$", open(".secrets.env").read(), re.M).group(1).strip()
OUT = sys.argv[1] if len(sys.argv) > 1 else "robot-call.mp3"
VOICE = "en-US-GuyNeural"

# (seconds after the call connects, action). "say" lines go into the fake microphone track.
SCRIPT = [
    (42, "key", "3"),
    (50, "say", "Marco, who came in through the volunteer gate around noon?"),
    (70, "key", "2"),
    (78, "say", "June, what time did you get to the fair today?"),
    (96, "say", "The gate scanner logged your badge at twelve ten. You were here early."),
    (116, "key", "0"),
    (122, "say", "Sergeant, I accuse June Pell. The scanner logged her badge at twelve ten, so her flight story is a lie."),
    (160, "end", ""),
]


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
        ctx = await browser.new_context(permissions=["microphone"])
        page = await ctx.new_page()
        page.on("console", lambda m: print("  [page]", m.text) if m.type in ("error", "warning") else None)
        await page.goto(BASE + "/")
        await page.click("#go")
        await page.wait_for_function("window.alibiCall && window.alibiCall.status() === 'open'", timeout=30000)
        t0 = time.monotonic()
        sid = await page.evaluate("window.alibiCall.parameters.CallSid")
        print("connected", sid)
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
