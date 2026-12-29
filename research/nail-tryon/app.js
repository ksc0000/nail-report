import { paintNail, outline, shaped } from './nailpaint.js';
const $ = s => document.querySelector(s), pic = $('#pic'), hud = $('#hud'), st = $('#st');
const COL = [['レッド', '#b01226'], ['ボルドー', '#5e1024'], ['コーラル', '#f0705f'], ['ピンク', '#ee8fae'], ['ミルクピンク', '#f3cfd2'], ['ヌード', '#d9a98e'], ['ホワイト', '#f7f4f2'], ['グレージュ', '#a89a92'], ['ラベンダー', '#b7a0dc'], ['くすみブルー', '#7f9fbe'], ['ネイビー', '#1c2b52'], ['グリーン', '#4c7a5f'], ['ブラック', '#1b1a1d']];
const STY = [['solid', 'ワンカラー'], ['french', 'フレンチ'], ['grad', 'グラデーション'], ['half', '先だけ染め'], ['magnet', 'マグネット'], ['glitter', 'ラメ']], FIN = [['gloss', 'つやつや'], ['matte', 'マット']], SHP = [['keep', '今のまま'], ['round', 'ラウンド'], ['oval', 'オーバル'], ['almond', 'アーモンド'], ['square', 'スクエア']];
const C2 = { french: '#fbfaf8', grad: '#8fb4f0', magnet: '#f3d9ff', glitter: '#fff0c8' }, clone = o => ({ ...o });
let id = null, photo = null, nails = [], sel = -1, only = false, look = { color: '#b01226', color2: '#fbfaf8', style: 'solid', finish: 'gloss', shape: 'keep', extend: 0, opacity: 1 }, drag = null, token = 0;
window.__nt = { get nails() { return nails; }, get id() { return id; }, get done() { return !polling; } };
let polling = false;
const post = async (u, b) => { const r = await fetch(u, { method: 'POST', headers: { 'X-NT': '1' }, body: b instanceof Blob ? b : JSON.stringify(b) }), j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.status); return j; };
const cur = () => only && sel >= 0 ? nails[sel].look : look;
function layout() { if (!photo) return; const b = $('#stage').getBoundingClientRect(), k = Math.min((b.width - 24) / pic.width, (b.height - 24) / pic.height); $('#view').style.width = pic.width * k + 'px'; $('#view').style.height = pic.height * k + 'px'; const d = devicePixelRatio || 1; hud.width = pic.width * k * d; hud.height = pic.height * k * d; hud.k = k * d; overlay(); }
let raf = 0; const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); overlay(); }); };
function render(plain) { const g = pic.getContext('2d', { willReadFrequently: true }); g.drawImage(photo.canvas, 0, 0); if (!plain) for (const n of nails) paintNail(g, photo, n.p, n.look); }
const handles = n => { const [cx, cy, a, L, w] = n.p, c = Math.cos(a), s = Math.sin(a); return { tip: [cx + c * L / 2, cy + s * L / 2], base: [cx - c * L / 2, cy - s * L / 2], side: [cx - s * w / 2, cy + c * w / 2] }; };
function overlay() {
  const g = hud.getContext('2d'), k = hud.k, d = devicePixelRatio || 1; g.clearRect(0, 0, hud.width, hud.height); if (hud.hide) return;
  nails.forEach((n, i) => { if (i !== sel && n.sure) return; g.beginPath(); outline(shaped(n.p, n.look)).forEach(([x, y], j) => g[j ? 'lineTo' : 'moveTo'](x * k, y * k)); g.closePath(); g.lineWidth = 1.5 * d; g.setLineDash(n.sure ? [] : [5 * d, 4 * d]); g.strokeStyle = '#fff'; g.shadowColor = '#0009'; g.shadowBlur = 3 * d; g.stroke(); g.setLineDash([]); });
  if (nails[sel]) for (const [x, y] of Object.values(handles(nails[sel]))) { g.beginPath(); g.arc(x * k, y * k, 6 * d, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2 * d; g.strokeStyle = '#b0304f'; g.stroke(); }
  if (drag?.line) { g.beginPath(); g.moveTo(drag.from[0] * k, drag.from[1] * k); g.lineTo(drag.line[0] * k, drag.line[1] * k); g.lineWidth = 3 * d; g.strokeStyle = '#fff'; g.stroke(); }
  g.shadowBlur = 0;
}
const add = r => nails.push({ p: r.p, auto: r.p.slice(), sure: r.sure, look: clone(look) });
async function open(job) {
  const my = ++token; st.textContent = '写真を読み込んでいます'; $('#empty').classList.add('off');
  try {
    const j = await job(); if (my !== token) return; const im = new Image(); im.src = `/img/${j.id}`; await im.decode(); if (my !== token) return;
    id = j.id; nails = []; sel = -1; only = false; const c = document.createElement('canvas'); c.width = pic.width = j.w; c.height = pic.height = j.h; photo = c.getContext('2d', { willReadFrequently: true }); photo.drawImage(im, 0, 0);
    $('#view').classList.remove('off'); $('#panel').classList.remove('off'); sync(); render(); layout(); polling = true; let got = 0, bad = 0;
    while (my === token) { let s; try { s = await (await fetch(`/job/${id}`)).json(); bad = 0; } catch (e) { if (++bad > 20) throw e; await new Promise(r => setTimeout(r, 700)); continue; } if (my !== token) return; if (s.nails.length > got) { s.nails.slice(got).forEach(add); got = s.nails.length; draw(); }
      if (s.done) { st.textContent = s.msg || (got ? '' : '爪が見つかりませんでした。根元から先へなぞると追加できます。'); break; } st.textContent = s.msg; await new Promise(r => setTimeout(r, 400)); }
    polling = false;
  } catch (e) { if (my !== token) return; polling = false; st.textContent = 'この写真は開けませんでした。JPEGかPNGで試してください。'; if (!photo) $('#empty').classList.remove('off'); }
}
document.querySelectorAll('.file').forEach(f => f.onchange = () => { const x = f.files[0]; f.value = ''; if (x) open(() => post('/open', x)); });
fetch('/samples').then(r => r.json()).then(l => { for (const name of l) { const b = document.createElement('button'); b.textContent = name; b.dataset.sample = name; b.onclick = () => open(() => post('/sample', { name })); $('#smp .row').append(b); } $('#smp').classList.toggle('off', !l.length); }).catch(() => {});
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const x = e.dataTransfer.files[0]; if (x) open(() => post('/open', x)); });
const at = e => { const b = hud.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * pic.width, (e.clientY - b.top) / b.height * pic.height]; }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const hit = q => { let best = -1, bd = 1.15; nails.forEach((n, i) => { const [cx, cy, a, L, w] = n.p, X = q[0] - cx, Y = q[1] - cy, d = Math.hypot((X * Math.cos(a) + Y * Math.sin(a)) / (L / 2), (-X * Math.sin(a) + Y * Math.cos(a)) / (w / 2)); if (d < bd) { bd = d; best = i; } }); return best; };
hud.onpointerdown = e => {
  if (!photo) return; hud.setPointerCapture(e.pointerId); const q = at(e), r = 16 * pic.width / hud.getBoundingClientRect().width;
  if (nails[sel]) { const h = Object.entries(handles(nails[sel])).map(([k, v]) => [dist(q, v), k]).sort((a, b) => a[0] - b[0])[0]; if (h[0] < r) { drag = { kind: h[1], p: nails[sel].p.slice() }; return; } }
  const i = hit(q); if (i >= 0) { sel = i; drag = { kind: 'move', from: q, p: nails[i].p.slice() }; } else { sel = -1; drag = { kind: 'new', from: q }; } sync(); overlay();
};
hud.onpointermove = e => {
  if (!drag) return; const q = at(e), p = nails[sel]?.p;
  if (drag.kind === 'new') { drag.line = q; return overlay(); } if (!p) return;
  if (drag.kind === 'move') { if (dist(q, drag.from) < 2 && !drag.go) return; drag.go = 1; p[0] = drag.p[0] + q[0] - drag.from[0]; p[1] = drag.p[1] + q[1] - drag.from[1]; }
  else if (drag.kind === 'side') { const a = p[2]; p[4] = Math.max(6, 2 * Math.abs(-(q[0] - p[0]) * Math.sin(a) + (q[1] - p[1]) * Math.cos(a))); }
  else { const h = handles({ p: drag.p }), t = drag.kind === 'tip' ? q : h.tip, b = drag.kind === 'base' ? q : h.base, L = dist(t, b); if (L < 8) return; p[0] = (t[0] + b[0]) / 2; p[1] = (t[1] + b[1]) / 2; p[2] = Math.atan2(t[1] - b[1], t[0] - b[0]); p[3] = L; }
  draw();
};
hud.onpointerup = hud.onpointercancel = async e => {
  const d = drag; drag = null; if (d?.kind !== 'new' || !d.line || e.type === 'pointercancel') return overlay(); overlay();
  if (dist(d.from, d.line) < pic.width * 0.012) return; const my = token, was = st.textContent; st.textContent = '形を合わせています';
  try { const r = await post('/fit', { id, base: d.from, tip: d.line }); if (my !== token) return; add(r); sel = nails.length - 1; st.textContent = polling ? was : r.sure ? '' : '輪郭がはっきりしません。丸を動かして合わせてください。'; sync(); draw(); } catch { if (my === token) st.textContent = 'うまく合いませんでした。もう一度なぞってください。'; }
};
const change = o => { if (only && sel >= 0) Object.assign(nails[sel].look, o); else { Object.assign(look, o); nails.forEach(n => Object.assign(n.look, o)); } sync(); draw(); };
const chips = (box, list, key, f) => list.forEach(([v, t]) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = t; b.dataset.v = v; b.onclick = () => f ? f(v) : change({ [key]: v }); $(box).append(b); });
COL.forEach(([t, v]) => { const b = document.createElement('button'); b.className = 'sw'; b.style.background = v; b.title = t; b.setAttribute('aria-label', t); b.dataset.v = v; b.onclick = () => change({ color: v }); $('#cols').append(b); });
{ const i = document.createElement('input'); i.type = 'color'; i.id = 'c1'; i.setAttribute('aria-label', '好きな色'); i.title = '好きな色'; i.oninput = () => change({ color: i.value }); $('#cols').append(i); }
chips('#styles', STY, 'style', v => change({ style: v, ...(C2[v] ? { color2: C2[v] } : {}) })); chips('#fin', FIN, 'finish'); chips('#shapes', SHP, 'shape');
$('#c2').oninput = e => change({ color2: e.target.value }); $('#ext').oninput = e => change({ extend: e.target.value / 100 }); $('#op').oninput = e => change({ opacity: e.target.value / 100 });
$('#all').onclick = () => { only = false; sync(); }; $('#onlysel').onclick = () => { only = true; if (sel < 0 && nails.length) sel = 0; sync(); overlay(); };
$('#del').onclick = () => { if (sel >= 0) { nails.splice(sel, 1); sel = -1; sync(); draw(); } }; $('#reset').onclick = () => { if (sel >= 0) { nails[sel].p = nails[sel].auto.slice(); draw(); } };
const peek = on => { if (!photo) return; hud.hide = on; render(on); overlay(); }; $('#cmp').onpointerdown = () => peek(true); for (const k of ['pointerup', 'pointerleave', 'pointercancel']) $('#cmp').addEventListener(k, () => hud.hide && peek(false)); $('#cmp').onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') peek(true); }; $('#cmp').onkeyup = $('#cmp').onblur = () => hud.hide && peek(false);
$('#save').onclick = () => { render(); pic.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `nail-${new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace(/[-:T]/g, '')}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/jpeg', 0.95); };
function sync() { const l = cur(), press = (s, v) => document.querySelectorAll(s).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); press('#cols .sw', l.color); press('#styles button', l.style); press('#fin button', l.finish); press('#shapes button', l.shape); $('#all').setAttribute('aria-pressed', !only); $('#onlysel').setAttribute('aria-pressed', only); $('#c1').value = l.color; $('#c2').value = l.color2; $('#ext').value = l.extend * 100; $('#op').value = l.opacity * 100; $('#c2row').classList.toggle('off', !C2[l.style]); $('#c2name').textContent = l.style === 'french' ? '先の色' : l.style === 'glitter' ? 'ラメの色' : l.style === 'magnet' ? '光の色' : '2色目'; $('#del').disabled = $('#reset').disabled = sel < 0; }
sync(); addEventListener('resize', layout);
