// ---- Görüntü işleme: gri tonlama, eşikleme, bağlantılı bileşenler, homografi, baloncuk okuma ----
const MARK_MIN = 0.40;   // işaretli sayılmak için mutlak alt doluluk
const MARK_GAP = 0.25;   // satırın "boş" seviyesinden en az bu kadar fazla dolu olmalı

const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cy - b.cy);
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];

// 1) Gri tonlama
function toGray(img) {
  const d = img.data, n = d.length / 4, g = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4)
    g[i] = (0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) | 0;
  return g;
}

// 2) Otsu eşiği: iki sınıf (siyah/beyaz) arası varyansı en büyük yapan değer
function otsu(g) {
  const h = new Array(256).fill(0);
  for (const v of g) h[v]++;
  const total = g.length; let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * h[i];
  let sB = 0, wB = 0, best = 0, th = 127;
  for (let i = 0; i < 256; i++) {
    wB += h[i]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sB += i * h[i];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; th = i; }
  }
  return th;
}
function binarize(g) {                       // 1 = siyah
  const th = otsu(g), b = new Uint8Array(g.length);
  for (let i = 0; i < g.length; i++) b[i] = g[i] < th ? 1 : 0;
  return b;
}

// 3) Bağlantılı bileşen analizi (4 komşuluk, yığın ile)
function components(bin, w, h, minS, maxS) {
  const lab = new Uint8Array(w * h), out = [];
  for (let i = 0; i < w * h; i++) {
    if (!bin[i] || lab[i]) continue;
    const st = [i], pix = []; lab[i] = 1;
    let minX = w, maxX = 0, minY = h, maxY = 0, sx = 0, sy = 0;
    while (st.length) {
      const p = st.pop(), x = p % w, y = (p / w) | 0;
      pix.push(p); sx += x; sy += y;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x > 0     && bin[p - 1] && !lab[p - 1]) { lab[p - 1] = 1; st.push(p - 1); }
      if (x < w - 1 && bin[p + 1] && !lab[p + 1]) { lab[p + 1] = 1; st.push(p + 1); }
      if (y > 0     && bin[p - w] && !lab[p - w]) { lab[p - w] = 1; st.push(p - w); }
      if (y < h - 1 && bin[p + w] && !lab[p + w]) { lab[p + w] = 1; st.push(p + w); }
    }
    const area = pix.length, bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (area < 20) continue;                                        // gürültü
    const c = { bw, bh, area, cx: sx / area, cy: sy / area };
    if (bw >= minS && bw <= maxS && bh >= minS && bh <= maxS) c.pix = pix;   // yalnızca adaylar
    out.push(c);
  }
  return out;
}

function findMarkers(bin, w, h) {
  const cand = [];
  for (const c of components(bin, w, h, w * 0.025, w * 0.2)) {
    if (!c.pix) continue;
    const ar = c.bw / c.bh, fill = c.area / (c.bw * c.bh);
    if (ar < 0.6 || ar > 1.67 || fill < 0.2 || fill > 0.8) continue;
    if (bin[Math.round(c.cy) * w + Math.round(c.cx)]) continue;    // içi boş olmalı (merkez beyaz)
    let r2 = 0;
    for (const p of c.pix) {
      const dx = (p % w) - c.cx, dy = ((p / w) | 0) - c.cy, d = dx * dx + dy * dy;
      if (d > r2) r2 = d;
    }
    c.q = Math.PI * r2 / c.area;
    if (c.q < 1.3 || c.q > 3.2) continue;
    c.size = Math.max(c.bw, c.bh); c.pix = null;
    cand.push(c);
  }
  if (cand.length < 4) return null;
  cand.sort((a, b) => b.size - a.size);
  for (let i = 0; i + 3 < cand.length; i++) {                       
    const g = cand.slice(i, i + 4);
    if (g[3].size >= 0.7 * g[0].size) { const mk = orderMarkers(g); if (mk) return mk; }
  }
  return null;
}

function orderMarkers(m) {
  const s = [...m].sort((a, b) => a.q - b.q);
  if (!(s[0].q < 2.3 && s[1].q - s[0].q > 0.25)) return null;               
  const BR = s[0], rest = s.slice(1);
  const TL = rest.reduce((a, b) => dist(a, BR) > dist(b, BR) ? a : b);   
  const [p, r] = rest.filter(x => x !== TL);
  const cr = t => (BR.cx - TL.cx) * (t.cy - TL.cy) - (BR.cy - TL.cy) * (t.cx - TL.cx);
  const TR = cr(p) < 0 ? p : r, BL = TR === p ? r : p;
  const ratio = dist(TL, TR) / dist(TL, BL);                        
  if (ratio < 0.4 || ratio > 1.0) return null;
  return { TL, TR, BL, BR };
}

function rotationAdvice(mk) {
  const ang = Math.atan2(mk.TR.cy - mk.TL.cy, mk.TR.cx - mk.TL.cx) * 180 / Math.PI;
  const d = ((-90 - ang + 540) % 360) - 180;
  return Math.abs(d) < 45 ? null : d;                               
}
function rotateText(d) {
  if (Math.abs(d) > 135) return '⟲ Formu 180° çevirin';
  return d < 0 ? '↺ Formu saat yönünün tersine 90° döndürün' : '↻ Formu saat yönünde 90° döndürün';
}

// 7) Homografi: 4 nokta çiftinden 8 bilinmeyenli doğrusal sistem (Gauss eleme)
function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) A[i].push(b[i]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = A[r][n];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}
function homography(src, dst) {                                     // src: mm, dst: piksel
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return [...solve(A, b), 1];
}
function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w };
}

// 8) Baloncuk okuma
function forDisk(W, H, cx, cy, r, fn) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
      if (x >= 0 && y >= 0 && x < W && y < H && (x - cx) ** 2 + (y - cy) ** 2 <= r * r) fn(y * W + x);
}

function readForm(gray, W, H, mk) {
  const keys = ['TL', 'TR', 'BL', 'BR'];
  const Hm = homography(keys.map(k => FORM.markers[k]), keys.map(k => ({ x: mk[k].cx, y: mk[k].cy })));

  const pos = bubbleCenters().map(b => {
    const c = applyH(Hm, b.x, b.y), e = applyH(Hm, b.x + b.rad, b.y);
    return { ...b, px: c.x, py: c.y, pr: Math.hypot(e.x - c.x, e.y - c.y) * 0.65 };  // iç disk: basılı çizgi dışarıda
  });
  if (pos.some(b => b.px < b.pr || b.py < b.pr || b.px > W - b.pr || b.py > H - b.pr)) return null;

  pos.forEach(b => {                                  // 1. geçiş: ortalama parlaklık
    let s = 0, n = 0; forDisk(W, H, b.px, b.py, b.pr, i => { s += gray[i]; n++; });
    b.mean = n ? s / n : 255;
  });
  const thr = median(pos.map(b => b.mean)) * 0.72;    // kâğıt parlaklığının %72'si altı = mürekkep
  pos.forEach(b => {                                  // 2. geçiş: doluluk oranı
    let d = 0, n = 0; forDisk(W, H, b.px, b.py, b.pr, i => { n++; if (gray[i] < thr) d++; });
    b.fill = n ? d / n : 0;
  });

  // Basılı harf/rakamlar yüzünden eşik her satıra (grup) göre belirlenir
  const groups = {};
  pos.forEach(b => (groups[b.t === 'id' ? 'i' + b.r : 'q' + b.q] ??= []).push(b));
  Object.values(groups).forEach(g => {
    const base = g.map(b => b.fill).sort((a, b) => a - b)[1];   // 2. en düşük = boş baloncuk seviyesi
    g.forEach(b => b.on = b.fill > MARK_MIN && b.fill > Math.min(base, 0.2) + MARK_GAP);
  });

  let no = '';
  for (let r = 0; r < 9; r++) {
    const m = groups['i' + r].filter(b => b.on);
    if (m.length !== 1) return null;                  // hane okunamadı/mükerrer → bu kare geçersiz
    no += m[0].d;
  }
  const answers = [], fills = [];
  for (let q = 0; q < 25; q++) {
    const g = groups['q' + q], m = g.filter(b => b.on);
    answers.push(m.length === 0 ? '' : m.length > 1 ? '*' : 'ABCDE'[m[0].o]);   // '' boş, '*' mükerrer
    fills.push(g.map(b => Math.round(b.fill * 100)));
  }
  return { studentNo: no, answers, fills, pos };
}
