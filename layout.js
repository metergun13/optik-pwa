// form.html'deki sabit koordinatlar (mm). form.html değişirse burası da değişmelidir.
const FORM = {
  W: 210, H: 297,
  markers: {                       // köşe işaretlerinin MERKEZLERİ
    TL: { x: 17.5,  y: 17.5  },    // kare
    TR: { x: 192.5, y: 17.5  },    // kare
    BL: { x: 17.5,  y: 279.5 },    // kare
    BR: { x: 192.5, y: 279.5 }     // daire (yön işareti)
  }
};

function bubbleCenters() {
  const L = [];
  // Öğrenci no: 9 satır (hane) x 10 sütun (rakam 0-9), çap 7 mm
  for (let r = 0; r < 9; r++)
    for (let d = 0; d < 10; d++)
      L.push({ t: 'id', r, d, x: 60 + d * 10, y: 62 + r * 8, rad: 3.5 });
  // Cevaplar: 25 soru x 5 seçenek, çap 6.5 mm, 3 sütun
  const colStarts = [25, 82.5, 140];
  for (let q = 0; q < 25; q++) {
    const sx = colStarts[Math.floor(q / 10)], y = 145 + (q % 10) * 13;
    for (let o = 0; o < 5; o++)
      L.push({ t: 'q', q, o, x: sx + 6 + o * 9, y, rad: 3.25 });
  }
  return L;
}
