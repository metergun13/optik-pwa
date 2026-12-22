// ---- Genel yardımcılar ----
const $ = id => document.getElementById(id);
const DEBUG = false;                                  // true: baloncuk halkaları kamera altında çizilir
const LS = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
};

const STUDENTS = {
  '234442001': 'Halil Arslan',
  '234442003': 'Elif Karaca',
  '234442006': 'Mert Yıldırım',
  '234442007': 'Zeynep Aydın',
  '234442011': 'Kerem Demir',
  '254442009': 'Metehan Ergün'
};

let key = LS.get('omr_key', null);
let results = LS.get('omr_results', []);

function isMobile() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
         (navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches);
}

document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
  if (!isMobile()) {                                  // masaüstü: yalnızca form yazdırma ekranı
    $('desktopView').hidden = false;
    $('formFrame').src = $('formFrame').dataset.src;
    return;
  }
  $('mobileView').hidden = false;
  initMobile();
});

// ---- Pop-up ----
function showModal({ cls, text }) {
  $('modalBox').className = cls;                      // ok: siyah zemin yeşil yazı / err: kırmızı zemin siyah yazı
  $('modalText').textContent = text;
  $('modal').hidden = false;
}
function showTick(txt) {                              // yeşil tik, 1 sn sonra kaybolur
  const t = $('tick'); t.textContent = '✔ ' + txt; t.hidden = false;
  clearTimeout(showTick.t); showTick.t = setTimeout(() => t.hidden = true, 1000);
}

function debugDraw(ctx, pos) {
  pos.forEach(b => {
    ctx.strokeStyle = b.on ? '#f00' : '#0f0';
    ctx.beginPath(); ctx.arc(b.px, b.py, b.pr, 0, 7); ctx.stroke();
  });
}

// ---- Otomatik tarayıcı ----
const Scanner = {
  mode: 'key', timer: null, busy: false, reads: [],
  lastRead: 0, lastSeen: 0, locked: false, rotateUntil: 0,
  canvas: document.createElement('canvas'),

  async start(mode) {
    if (mode === 'student' && !key) {                 // anahtarsız öğrenci taraması engellenir
      showModal({ cls: 'err', text: 'Önce cevap anahtarını okutmalısınız.\nCevap anahtarı kaydedilmeden öğrenci formu okutulamaz.' });
      return;
    }
    if (mode === 'key' && key) {
      showModal({ cls: 'ok', text: 'Cevap anahtarı zaten kayıtlı.\nYeniden okutmak için önce silin.' });
      return;
    }
    this.stop();
    if (!(await startCamera())) return;
    this.mode = mode; this.reads = []; this.locked = false;
    $('btnCam').textContent = 'Kamerayı kapat';
    setStatus('Formu kameraya tutun…');
    this.timer = setInterval(() => { if (!this.busy) { this.busy = true; try { this.tick(); } finally { this.busy = false; } } }, 250);
  },
  stop() {
    clearInterval(this.timer); this.timer = null;
    stopCamera(); setStatus('Kamera kapalı');
    $('btnCam').textContent = 'Kamerayı aç';
    $('rotateBanner').hidden = true; $('tick').hidden = true;
  },

  tick() {
    const v = video();
    if (!v.videoWidth || !$('modal').hidden) return;
    const now = performance.now();
    if (now > this.rotateUntil) $('rotateBanner').hidden = true;     // uyarı en az 2 sn kalır

    const W = Math.min(1280, v.videoWidth), H = Math.round(v.videoHeight * W / v.videoWidth);
    const cv = this.canvas; cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, W, H);
    const gray = toGray(ctx.getImageData(0, 0, W, H));
    const mk = findMarkers(binarize(gray), W, H);

    if (!mk) {
      setStatus('4 köşe işareti aranıyor… Üç kare ve daire kadrajda olmalı.');
      if (now - this.lastSeen > 1500) { this.locked = false; this.reads = []; }   // form çekildi → yeni forma hazır
      return;
    }
    this.lastSeen = now;
    if (this.locked) { setStatus('Okuma tamamlandı. Yeni form için bu formu kameradan çekin.'); return; }

    const adv = rotationAdvice(mk);
    if (adv !== null) {
      $('rotateBanner').textContent = rotateText(adv);
      $('rotateBanner').hidden = false;
      this.rotateUntil = now + 2000; this.reads = [];
      return;
    }
    if (now - this.lastRead < 350) return;

    const res = readForm(gray, W, H, mk);
    if (!res) {
      this.reads = [];
      setStatus('Okunamadı. Formu sabit ve düz tutun, feneri deneyin.');
      return;
    }
    if (DEBUG) debugDraw(ctx, res.pos);
    this.lastRead = now;
    this.handle(res);
  },

  handle(res) {
    if (this.mode === 'key' && res.studentNo !== '000000000')
      return setStatus('Bu cevap anahtarı değil (numara 000000000 olmalı).');
    if (this.mode === 'student' && res.studentNo === '000000000')
      return setStatus('Bu bir cevap anahtarı formu. Öğrenci formu okutun.');

    if (!$('threeStep').checked) return this.finish(res);

    const sig = res.studentNo + '|' + res.answers.join(',');
    if (this.reads.length && this.reads[this.reads.length - 1] !== sig) {
      this.reads = [];                                              // farklı sonuç → doğrulama yeniden başlar
      return setStatus('Okumalar farklı çıktı, doğrulama yeniden başlıyor.');
    }
    this.reads.push(sig);
    if (this.reads.length < 3) return showTick(this.reads.length + '/3');
    this.reads = []; this.finish(res);
  },

  finish(res) {
    this.locked = true;
    if (this.mode === 'key') finishKey(res); else finishStudent(res);
  }
};

function finishKey(res) {
  if (res.answers.every(a => a === '')) { Scanner.locked = false; return setStatus('Anahtarda hiç işaretli cevap yok.'); }
  if (res.answers.includes('*')) { Scanner.locked = false; return setStatus('Anahtarda birden fazla işaretli soru var. Formu düzeltin.'); }
  key = res.answers; LS.set('omr_key', key); renderKey();
  Scanner.stop();
  showModal({ cls: 'ok', text: '✔ Cevap anahtarı okundu ve kaydedildi.' });
}

function finishStudent(res) {
  const ev = evaluate(key, res.answers);
  const reg = STUDENTS[res.studentNo];
  const rec = {
    no: res.studentNo, name: reg || $('manualName').value.trim(), registered: !!reg,
    answers: res.answers, time: Date.now(), ...ev
  };
  const i = results.findIndex(r => r.no === rec.no);
  i >= 0 ? results[i] = rec : results.push(rec);        // aynı öğrenci tekrar okunursa güncellenir
  LS.set('omr_results', results); renderResults();
  $('manualName').value = '';
  showModal({ cls: 'ok', text: `✔ Okuma tamamlandı\n${rec.no} ${rec.name || '(sistemde kayıtlı değil)'}\nPuan: ${ev.puan}   Doğru: ${ev.dogru}   Yanlış: ${ev.yanlis}   Boş: ${ev.bos}` });
}

// ---- Arayüz ----
function initMobile() {
  $('threeStep').checked = LS.get('omr_3step', true);
  $('threeStep').onchange = e => LS.set('omr_3step', e.target.checked);
  $('btnOpenForm').onclick = () => window.open('form.html', '_blank');
  $('modalClose').onclick = () => $('modal').hidden = true;

  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    Scanner.stop();
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.panel').forEach(p => p.hidden = p.id !== b.dataset.tab);
    const slot = { keyPanel: 'keyCam', stuPanel: 'stuCam' }[b.dataset.tab];
    if (slot) $(slot).appendChild($('cameraBox'));      // tek kamera kutusu aktif sekmeye taşınır
    Scanner.mode = { keyPanel: 'key', stuPanel: 'student' }[b.dataset.tab] || Scanner.mode;
  });
  $('keyCam').appendChild($('cameraBox'));

  $('btnCam').onclick = () => Scanner.timer ? Scanner.stop() : Scanner.start(Scanner.mode);
  $('btnTorch').onclick = toggleTorch;
  $('btnKeyDelete').onclick = () => {
    if (!confirm('Cevap anahtarı silinsin mi?')) return;
    Scanner.stop();
    key = null; localStorage.removeItem('omr_key'); renderKey();
  };
  $('btnClear').onclick = () => {
    if (!confirm('Tüm sonuçlar silinsin mi? (Cevap anahtarı korunur)')) return;
    results = []; LS.set('omr_results', results); renderResults();   // 'omr_key'e dokunulmaz
  };
  $('btnCsv').onclick = downloadCSV;
  if (DEBUG) $('cameraBox').appendChild(Scanner.canvas);
  renderKey(); renderResults();
}

function renderKey() {
  $('keyGrid').innerHTML = key
    ? key.map((k, i) => `<div class="cell"><small>${i + 1}. soru</small><b>${k || '—'}</b></div>`).join('')
    : '';
  $('btnKeyDelete').hidden = !key;
}

function cardsHTML(rows) {
  return rows.map(r => `<div class="cell ${r.durum}"><small>${r.q}. soru</small>
    <b>${r.durum === 'mukerrer' ? 'MÜKERRER' : r.ans || 'BOŞ'}</b><small>Anahtar: ${r.key}</small></div>`).join('');
}

function renderResults() {
  $('resList').innerHTML = results.length ? results.map((r, i) => `
    <details class="res">
      <summary><b>${r.no}</b> · ${r.name || 'Sistemde bulunamadı'} · Puan <b>${r.puan}</b></summary>
      <div class="meta">Doğru: ${r.dogru} · Yanlış: ${r.yanlis} · Boş: ${r.bos}</div>
      ${r.registered ? '' : `<input class="nameIn" data-i="${i}" placeholder="Ad Soyad (elle gir)" value="${r.name || ''}">`}
      <div class="legend"><span>🟩 Doğru</span><span>🟥 Yanlış</span><span>🟦 Boş</span><span>🟨 Mükerrer</span></div>
      <div class="grid">${cardsHTML(r.rows)}</div>
    </details>`).join('') : '<p>Henüz sonuç yok.</p>';
  document.querySelectorAll('.nameIn').forEach(inp => inp.onchange = () => {
    results[inp.dataset.i].name = inp.value.trim(); LS.set('omr_results', results); renderResults();
  });
}

function downloadCSV() {
  const head = ['Öğrenci No', 'Ad Soyad', 'Puan', 'Doğru', 'Yanlış', 'Boş', ...Array.from({ length: 25 }, (_, i) => 'S' + (i + 1))];
  const rows = results.map(r => [
    r.no, r.name || '', String(r.puan).replace('.', ','), r.dogru, r.yanlis, r.bos,
    ...r.answers.map(a => a === '' ? 'BOŞ' : a === '*' ? 'MÜKERRER' : a)
  ]);
  const csv = '\uFEFF' + [head, ...rows]                 // BOM → Türkçe karakterler Excel'de bozulmaz
    .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'sonuclar.csv' });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
