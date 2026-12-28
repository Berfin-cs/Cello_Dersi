"use strict";
/* Kademeli birleştirme adımları. Kısım numaraları 0'dan başlar, [ilk, son] dahil.
   Tam:    1, 2, 1–2, 3, 1–3, ...
   Bloklu: her 4'lü blok kendi içinde kademeli öğrenilir, sonra baştan o bloğun sonuna kadar birleştirilir. */
function cumulative(a, b, steps) {
  for (let k = a; k <= b; k++) {
    steps.push([k, k]);
    if (k > a) steps.push([a, k]);
  }
}

function buildSteps(a, b, blockSize = 0) {
  const steps = [];
  if (!blockSize || b - a + 1 <= blockSize) { cumulative(a, b, steps); return steps; }
  for (let s = a; s <= b; s += blockSize) {
    const e = Math.min(b, s + blockSize - 1);
    cumulative(s, e, steps);
    if (s > a) steps.push([a, e]);
  }
  return steps;
}

/* Öğrencinin toplam çaldığı kısım sayısı: tam yöntemin uzun parçalarda neden yorduğunu gösterir. */
function playedLength(steps) { return steps.reduce((sum, [a, b]) => sum + b - a + 1, 0); }

if (typeof module !== "undefined") module.exports = { buildSteps, playedLength };
