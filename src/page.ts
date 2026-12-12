import { escapeXml as esc } from "./twilio";

export function pageHtml(o: { phone: string; browser?: boolean; caseTitle: string; cases: number }): string {
  const tel = o.phone.replace(/[^\d+]/g, "");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Alibi Line — call in, crack the case</title>
<style>
  :root { --ink:#f3ead7; --dim:#b9ad94; --bg:#0f0d0b; --card:#1a1612; --amber:#f2b134; --red:#d2483c; }
  * { box-sizing: border-box; }
  body { margin:0; background: radial-gradient(1200px 600px at 70% -10%, #2a2016 0%, var(--bg) 60%); color:var(--ink);
         font: 17px/1.55 Georgia, "Times New Roman", serif; min-height:100vh; }
  main { max-width: 760px; margin: 0 auto; padding: 48px 22px 64px; }
  .tag { letter-spacing:.3em; text-transform:uppercase; font: 600 12px/1 ui-monospace, Consolas, monospace; color:var(--amber); }
  h1 { font-size: clamp(42px, 8vw, 72px); line-height:1; margin:.25em 0 .15em; letter-spacing:-.02em; }
  .lede { color:var(--dim); font-size:19px; margin:0 0 28px; }
  .phone { display:block; background:var(--card); border:1px solid #3a2f22; border-radius:14px; padding:22px 24px; text-decoration:none; color:var(--ink); }
  .phone b { display:block; font: 700 clamp(28px,6vw,44px)/1.1 ui-monospace, Consolas, monospace; color:var(--amber); }
  .phone span { color:var(--dim); font-size:15px; }
  .case { margin:26px 0; padding:16px 20px; border-left:3px solid var(--red); background:#17120e; }
  .case small { color:var(--dim); font: 12px ui-monospace, Consolas, monospace; letter-spacing:.15em; text-transform:uppercase; }
  .case div { font-size:24px; }
  ol { padding-left: 22px; } li { margin: 6px 0; }
  kbd { font: 600 14px ui-monospace, Consolas, monospace; background:#2a221a; border:1px solid #4a3c2c; border-radius:5px; padding:1px 7px; }
  table { width:100%; border-collapse: collapse; font: 15px ui-monospace, Consolas, monospace; }
  th, td { text-align:left; padding:8px 6px; border-bottom:1px solid #2c241b; }
  th { color:var(--dim); font-weight:600; }
  td.n { text-align:right; }
  .web { margin-top:14px; background:var(--card); border:1px solid #3a2f22; border-radius:14px; padding:18px 24px; }
  .web button { font: 600 16px ui-monospace, Consolas, monospace; border-radius:10px; border:1px solid #5a4630; background:#2a2016; color:var(--ink); padding:10px 16px; cursor:pointer; }
  .web button.go { background:var(--amber); color:#1a1209; border-color:var(--amber); }
  .web button.end { background:var(--red); border-color:var(--red); color:#fff; }
  .web button.hit { background:var(--amber); color:#1a1209; }
  .web .pad { display:none; gap:8px; margin-top:12px; flex-wrap:wrap; }
  .web.live .pad { display:flex; }
  .web small { display:block; color:var(--dim); margin-top:8px; font-size:14px; }
  footer { margin-top:40px; color:#7d735f; font-size:13px; }
</style>
</head>
<body>
<main>
  <div class="tag">Night desk · open 24/7</div>
  <h1>Alibi Line</h1>
  <p class="lede">A murder-mystery hotline. Call in, interrogate the suspects yourself, live, by voice, and name the culprit before the trail goes cold. A new case every midnight.</p>
  <a class="phone" href="${tel ? `tel:${esc(tel)}` : "#"}"><b>${esc(o.phone || "Number coming soon")}</b><span>Tap to call · standard rates apply</span></a>
  ${o.browser ? `<div class="web" id="web">
    <button class="go" id="go">Play in your browser</button>
    <div class="pad"><button data-d="1">1</button><button data-d="2">2</button><button data-d="3">3</button><button data-d="0">0 · desk</button><button class="end" id="end">Hang up</button></div>
    <small id="st">No phone? Same game over your microphone, from anywhere.</small>
  </div>` : ""}
  <div class="case"><small>Tonight's case</small><div>${esc(o.caseTitle)}</div></div>
  <h2>How to play</h2>
  <ol>
    <li>Sergeant Malone reads you the case and the three suspects.</li>
    <li>Say a name, or press <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>, to be patched through. Ask them anything.</li>
    <li>Everyone hides something. Only one of them did it. Catch the lie that doesn't fit.</li>
    <li>Press <kbd>0</kbd> to return to the desk, then say <em>"It was ___, because ___."</em></li>
    <li>Fewer questions and a faster solve mean more points. Confront the culprit with the right evidence and they might crack.</li>
  </ol>
  <h2>Today's best detectives</h2>
  <table><thead><tr><th>#</th><th>Detective</th><th class="n">Points</th><th class="n">Time</th><th class="n">Questions</th></tr></thead>
  <tbody id="board"><tr><td colspan="5">No case closed yet today. Be the first.</td></tr></tbody></table>
  <footer>${o.cases} hand-written fair-play cases in rotation. Phone numbers are never shown or stored; detectives are listed by the last two digits only.</footer>
</main>
<script>
fetch('/api/board').then(r => r.json()).then(d => {
  if (!d.board || !d.board.length) return;
  const fmt = s => Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
  document.getElementById('board').innerHTML = d.board.map((e,i) =>
    '<tr><td>'+(i+1)+'</td><td>'+e.name.replace(/[<>&]/g,'')+'</td><td class="n">'+e.points+'</td><td class="n">'+fmt(e.seconds)+'</td><td class="n">'+e.questions+'</td></tr>').join('');
}).catch(() => {});
</script>
${o.browser ? `<script src="https://cdn.jsdelivr.net/npm/@twilio/voice-sdk@2.19.1/dist/twilio.min.js"></script>
<script>
(() => {
  const box = document.getElementById('web'), st = document.getElementById('st');
  let id = localStorage.getItem('alibi-id');
  if (!id) { id = 'web' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'); localStorage.setItem('alibi-id', id); }
  let call = null;
  const end = () => { box.classList.remove('live'); document.getElementById('go').disabled = false; call = null; };
  document.getElementById('go').onclick = async () => {
    document.getElementById('go').disabled = true; st.textContent = 'Connecting…';
    try {
      const tk = window.alibiTest && window.alibiTest.testKey ? '&testKey=' + encodeURIComponent(window.alibiTest.testKey) : '';
      const r = await fetch('/token?id=' + id + tk);
      if (!r.ok) throw new Error(r.status === 429 ? 'Too many calls from this IP — wait a few minutes.' : 'Token HTTP ' + r.status);
      const { token } = await r.json();
      const device = new Twilio.Device(token, { closeProtection: true });
      call = await device.connect({ params: Object.assign({ source: 'web' }, window.alibiTest || {}) });
      window.alibiCall = call;
      call.on('accept', () => { box.classList.add('live'); st.textContent = 'Connected. Speak, or use the keys: 1–3 suspects, 0 the desk.'; });
      call.on('disconnect', () => { st.textContent = 'Call ended.'; end(); device.destroy(); });
      call.on('error', e => { st.textContent = 'Error: ' + e.message; });
    } catch (e) { st.textContent = 'Could not connect: ' + (e.message || e); end(); }
  };
  box.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    if (!call) return;
    call.sendDigits(b.dataset.d);
    b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 400);
  });
  document.getElementById('end').onclick = () => call && call.disconnect();
})();
</script>` : ""}
</body>
</html>`;
}
