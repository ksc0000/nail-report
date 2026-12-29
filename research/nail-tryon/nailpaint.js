// Nail outline and paint. Pure canvas code with no imports, so that it can be moved into the product or ported to Swift.
// Nail p = [cx, cy, angle(base->tip), length, width, taper, tipPower, basePower, bend, skew] in photo pixels.
export const SHAPES = { keep: null, round: { kt: 2.3, ft: 0.02 }, oval: { kt: 2.0, ft: 0.16 }, almond: { kt: 1.75, ft: 0.3 }, square: { kt: 6, ft: 0.03 } };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function shaped(p, look) { // longer nail / other tip shape: the base stays where it is
  const q = p.slice(), s = SHAPES[look.shape || 'keep'], d = p[3] * (look.extend || 0);
  q[3] += d; q[0] += Math.cos(p[2]) * d / 2; q[1] += Math.sin(p[2]) * d / 2;
  if (s) { q[6] = s.kt; q[5] = Math.min(q[5], 0.06); q[8] = q[8] / 2; q[10] = s.ft; } // q[10]: narrowing of the free part only, so the nail bed stays covered
  return q;
}
export function outline(p, n = 60) {
  const [cx, cy, a, L, w, tp, kt0, kb0, bd, sk, ft = 0] = p, kt = clamp(kt0, 1.5, 7), kb = clamp(kb0, 2, 6), split = -0.15, up = [], dn = [];
  for (let i = 0; i < n; i++) {
    const t = Math.sin((-1 + 2 * i / (n - 1)) * Math.PI / 2), h = (t > split ? Math.pow(Math.max(0, 1 - Math.pow((t - split) / (1 - split), kt)), 1 / kt) : Math.pow(Math.max(0, 1 - Math.pow((split - t) / (1 + split), kb)), 1 / kb)) * w / 2 * (1 - tp * (t + 1) / 2) * (1 - ft * Math.pow(Math.max(0, t), 1.6));
    const x = t * L / 2, y = bd * w * (1 - t * t) / 2; up.push([x, y + h]); dn.push([x, y - h]);
  }
  const c = Math.cos(a), s = Math.sin(a);
  return up.concat(dn.reverse()).map(([x, y]) => { const X = x + sk * y * clamp(0.6 - x / L, 0, 1); return [cx + X * c - y * s, cy + X * s + y * c]; });
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), step = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = (x, y, k) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
function light(px, al, W, H, w) { // slow light and shade of the photo inside the nail, highlights and pattern removed
  const k = Math.max(1, Math.round(w / 14)), gw = Math.ceil(W / k) + 1, gh = Math.ceil(H / k) + 1, S = new Float32Array(gw * gh), N = new Float32Array(gw * gh), all = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (al[y * W + x] > 0.6) { const i = (y * W + x) * 4; all.push(Math.max(px[i], px[i + 1], px[i + 2]) / 255); }
  if (!all.length) return () => 1;
  all.sort((a, b) => a - b); const top = all[Math.floor(all.length * 0.85)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (al[y * W + x] > 0.6) { const i = (y * W + x) * 4, g = Math.floor(y / k) * gw + Math.floor(x / k); S[g] += Math.min(top, Math.max(px[i], px[i + 1], px[i + 2]) / 255); N[g]++; }
  const r = 4, ker = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * 1.9 ** 2))), blur = A => { for (const [dx, dy] of [[1, 0], [0, 1]]) { const B = new Float32Array(A.length); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0; for (let j = -r; j <= r; j++) { const X = x + dx * j, Y = y + dy * j; if (X >= 0 && Y >= 0 && X < gw && Y < gh) s += A[Y * gw + X] * ker[j + r]; } B[y * gw + x] = s; } A = B; } return A; };
  const s = blur(S), n = blur(N), G = s.map((v, i) => n[i] > 1e-3 ? v / n[i] : 0), vs = Array.from(G).filter(v => v > 0).sort((a, b) => a - b), ref = vs[Math.floor(vs.length * 0.7)] || 1;
  return (x, y) => { const X = clamp(x / k - 0.5, 0, gw - 1.001), Y = clamp(y / k - 0.5, 0, gh - 1.001), a = X | 0, b = Y | 0, u = X - a, v = Y - b, g = (i, j) => G[j * gw + i] || ref; return clamp((g(a, b) * (1 - u) * (1 - v) + g(a + 1, b) * u * (1 - v) + g(a, b + 1) * (1 - u) * v + g(a + 1, b + 1) * u * v) / ref, 0.55, 1.12); };
}
export function paintNail(ctx, photo, p0, look) { // ctx: target canvas; photo: 2D context holding the untouched photo
  const p = shaped(p0, look), o = outline(p, 80), CW = ctx.canvas.width, CH = ctx.canvas.height, x0 = Math.max(0, Math.floor(Math.min(...o.map(v => v[0])) - 6)), y0 = Math.max(0, Math.floor(Math.min(...o.map(v => v[1])) - 6)), x1 = Math.min(CW, Math.ceil(Math.max(...o.map(v => v[0])) + 6)), y1 = Math.min(CH, Math.ceil(Math.max(...o.map(v => v[1])) + 6)), W = x1 - x0, H = y1 - y0;
  if (W < 4 || H < 4) return;
  const cover = pts => { const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x - x0, y - y0)); g.fill(); const d = g.getImageData(0, 0, W, H).data, A = new Float32Array(W * H); for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3] / 255; return A; };
  let al = cover(o); const own = (look.extend || look.shape && look.shape !== 'keep') ? cover(outline(p0, 80)) : al;
  { const B = new Float32Array(al.length); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { let s = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) s += al[(y + j) * W + x + i] * (i ? 1 : 2) * (j ? 1 : 2); B[y * W + x] = s / 16; } al = B; }
  const src = photo.getImageData(x0, y0, W, H).data, lit = light(src, own, W, H, p[4]), out = ctx.getImageData(x0, y0, W, H), D = out.data, [cx, cy, a, L, w] = p, ca = Math.cos(a), sa = Math.sin(a), A = hex(look.color), B = hex(look.color2 || '#ffffff'), matte = look.finish === 'matte', op = look.opacity ?? 1, cell = Math.max(1.6, w / 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, m = al[i]; if (m <= 0.003) continue;
    const X = x + x0 - cx, Y = y + y0 - cy, u = (X * ca + Y * sa) / (L / 2), v = (-X * sa + Y * ca) / (w / 2);
    let c = A, k = op, add = 0;
    if (look.style === 'french') { const t = step(u, 0.5 - 0.3 * v * v, 0.56 - 0.3 * v * v); c = A.map((q, j) => q * (1 - t) + B[j] * t); k = op * (0.72 + 0.28 * t); }
    else if (look.style === 'grad') { const t = step(u, -0.75, 0.85); c = A.map((q, j) => q * (1 - t) + B[j] * t); }
    else if (look.style === 'half') { const t = step(u, -0.35, 0.75); c = A; k = op * t; }
    else if (look.style === 'magnet') { const g = Math.exp(-(((v * 0.8 + u * 0.45) / 0.26) ** 2)); c = A.map((q, j) => q * (0.42 + 0.3 * g) + B[j] * g * 0.75); add = (rnd(Math.floor(x / 1.5), Math.floor(y / 1.5), 3) - 0.5) * 0.14 * g; }
    else if (look.style === 'glitter') { const gx = Math.floor(x / cell), gy = Math.floor(y / cell), r = rnd(gx, gy, 1), t = r > 0.62 ? (r - 0.62) / 0.38 : 0; c = A.map((q, j) => q * (0.82 + 0.25 * rnd(gx, gy, 2)) + B[j] * t * 0.75); add = r > 0.965 ? 0.45 : 0; }
    const sh = lit(x, y) * (1 - 0.3 * Math.min(1, Math.abs(v)) ** 3), g = matte ? Math.exp(-(((v + 0.3) / 0.5) ** 2)) * 0.07 : Math.exp(-(((v + 0.42) / 0.13) ** 2)) * Math.exp(-(((u - 0.1) / 0.55) ** 4)) * 0.6 + Math.exp(-(((v - 0.55) / 0.07) ** 2)) * Math.exp(-(((u + 0.1) / 0.4) ** 4)) * 0.18;
    const solid = own[i] > 0.5 ? k : Math.max(k, 0.88);
    for (let j = 0; j < 3; j++) { const bg = D[i * 4 + j] / 255; let r = clamp(c[j] * sh + add, 0, 1); r = bg * (1 - solid) + r * solid; r = 1 - (1 - r) * (1 - g); D[i * 4 + j] = Math.round(255 * (bg * (1 - m) + r * m)); }
  }
  ctx.putImageData(out, x0, y0);
}
