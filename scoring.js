// Puanlama: Puan = Doğru / Anahtardaki soru sayısı x 100. Yanlış ve boş için ayrıca puan düşülmez.
function evaluate(key, ans) {
  const rows = []; let dogru = 0, yanlis = 0, bos = 0, total = 0;
  key.forEach((k, i) => {
    if (!k) return;                                   // anahtarda işaretli olmayan soru değerlendirilmez
    total++;
    const a = ans[i]; let durum;
    if (a === '')       { durum = 'bos';      bos++; }
    else if (a === '*') { durum = 'mukerrer'; yanlis++; }   // mükerrer = yanlış sayılır, kart sarı
    else if (a === k)   { durum = 'dogru';    dogru++; }
    else                { durum = 'yanlis';   yanlis++; }
    rows.push({ q: i + 1, key: k, ans: a, durum });
  });
  const puan = total ? Math.round(dogru / total * 10000) / 100 : 0;
  return { dogru, yanlis, bos, total, puan, rows };
}
