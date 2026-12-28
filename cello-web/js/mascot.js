"use strict";
/* Maestro Arşe: peruklu çello hoca. 4 hâl: idle (bekler), listening (dinler), celebrate (sevinir), guide (yol gösterir). */
const MASCOT = { timer: null };
const CHEERS = ["Bravo!", "Harika!", "Tam isabet!", "Mükemmel!", "İşte bu!", "Çok zarif!"];
const HINTS = ["Az kaldı. Aşağıdaki ipucuna bak, sonra tekrar dene.", "Bir daha dene; parmağının yerine dikkat.", "Kulağını aç, sesi biraz düzelt."];
const pick = a => a[Math.floor(Math.random() * a.length)];

function setMascot(state, text, holdMs = 0) {
  clearTimeout(MASCOT.timer);
  const m = $("mascot");
  if (m.dataset.state === state && state === "celebrate") {   // sevinmeyi baştan oynat
    m.dataset.state = "idle"; void m.getBoundingClientRect();
  }
  m.dataset.state = state;
  if (text !== undefined) {
    const b = $("bubble");
    b.textContent = pretty(text);
    b.classList.remove("say"); void b.offsetWidth; b.classList.add("say");
  }
  if (holdMs) {
    MASCOT.timer = setTimeout(() => { m.dataset.state = LIVE.mode ? "listening" : "idle"; }, holdMs);
  }
}

const learning = () => typeof LEARN !== "undefined" && LEARN.on;

document.addEventListener("cello:listening", () => {
  setMascot("listening", learning() ? undefined : "Kulağım sende. Ekrandaki notayı çal; ipuçlarını kadranın altına yazıyorum.");
});
document.addEventListener("cello:feedback", e => {
  const { code, passed } = e.detail;
  if (passed) setMascot("celebrate", learning() ? undefined : pick(CHEERS), 900);
  else if (code !== "OK" && code !== "TOO_QUIET" && $("mascot").dataset.state !== "celebrate") {
    setMascot("guide", learning() ? undefined : pick(HINTS), 1600);
  }
});
document.addEventListener("cello:practice-done", e => {
  if (learning()) return;
  const { total, first } = e.detail;
  setMascot("celebrate", `Bitirdin! ${total} notanın ${first} tanesini ilk denemede doğru çaldın.`, 2600);
});
document.addEventListener("cello:play", () => {
  if (!learning()) setMascot("idle", "Dinle ve sapı izle: parlayan yer şimdiki nota, kesik çizgili olan sıradaki.");
});
document.addEventListener("cello:song", () => {
  if (!learning()) setMascot("idle", `"${$("songTitle").textContent}" hazır. Önce Çal'a basıp dinleyelim, sonra "Adım adım öğren" ile birlikte çalışalım.`);
});
