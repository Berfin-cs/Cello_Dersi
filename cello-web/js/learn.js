"use strict";
/* Faz 3: Öğrenme modu. Önce dinlet, sonra mikrofonla çaldır; %80 ve üstü doğruysa adım geçilir.
   Öğrenci sırayı izleyebilir ya da istediği adıma, istediği kısma atlayabilir:
   adım çiplerine ya da zaman şeridindeki Roma rakamlarına dokunması yeter. */
const PASS = 0.8;
const LEARN = {
  on: false, phase: null,           // "demo" | "try" | "result"
  steps: [], i: 0, done: new Set(), key: "", savedLoop: false, savedSel: null, timer: null,
  runFirst: 0, runTotal: 0, full: false, A: 0, B: 0,
};

const stepLabel = ([a, b]) => (a === b ? roman(a + 1) : `${roman(a + 1)}–${roman(b + 1)}`);
const starsFor = acc => (acc >= 1 ? 3 : acc >= 0.9 ? 2 : 1);

function saveProgress() {
  const all = store.get("progress", {});
  all[LEARN.key] = { done: [...LEARN.done], current: LEARN.i, total: LEARN.steps.length };
  store.set("progress", all);
}

function loadProgress() {
  const saved = store.get("progress", {})[LEARN.key];
  LEARN.done = new Set();
  if (!saved) return 0;
  if (Array.isArray(saved.done)) saved.done.filter(k => k < LEARN.steps.length).forEach(k => LEARN.done.add(k));
  else for (let k = 0; k < Math.min(saved.step || 0, LEARN.steps.length); k++) LEARN.done.add(k);   // eski kayıt biçimi
  return nextUndone(-1);
}

/* Verilen adımdan sonraki ilk geçilmemiş adım; yoksa baştan ara; hepsi geçildiyse -1. */
function nextUndone(after) {
  const n = LEARN.steps.length;
  for (let k = after + 1; k < n; k++) if (!LEARN.done.has(k)) return k;
  for (let k = 0; k <= after && k < n; k++) if (!LEARN.done.has(k)) return k;
  return -1;
}

/* ---------- Ekran ---------- */
function drawSteps() {
  $("steps").hidden = false;
  $("steps").innerHTML = LEARN.steps.map((s, k) => {
    const cls = [LEARN.done.has(k) ? "done" : "", k === LEARN.i && LEARN.on ? "current" : ""].join(" ").trim();
    const what = s[0] === s[1] ? `${roman(s[0] + 1)}. kısım` : `${stepLabel(s)}. kısımlar birlikte`;
    return `<li class="${cls}"${k === LEARN.i && LEARN.on ? ' aria-current="step"' : ""}><button data-k="${k}" title="${k + 1}. adım: ${what}${LEARN.done.has(k) ? " (geçildi)" : ""}">${stepLabel(s)}</button></li>`;
  }).join("");
}

function setLearnButtons() {
  $("learnBtn").setAttribute("aria-pressed", String(LEARN.on));
  $("learnBtn").textContent = LEARN.on ? "Öğrenmeyi bitir" : "Adım adım öğren";
  $("learnReplay").hidden = $("learnSkip").hidden = $("learnReset").hidden = !LEARN.on;
}

/* ---------- Akış ---------- */
function prepare(A, B) {
  const block = $("blockMerge").checked && B - A + 1 > 6 ? 4 : 0;
  LEARN.A = A; LEARN.B = B;
  LEARN.full = A === 0 && B === S.sections.length - 1;
  LEARN.steps = buildSteps(A, B, block);
  LEARN.key = `${S.key}|${A}-${B}|${block}`;
}

function startLearn(startAt = null) {
  if (!S.notes.length) return;
  if (LIVE.mode) stopLive();
  if (S.playing) pause();
  const sameScope = LEARN.steps.length && LEARN.key.startsWith(`${S.key}|`) && startAt !== null;
  if (!sameScope) {
    const [A, B] = S.sel || [0, S.sections.length - 1];
    prepare(A, B);
  }
  LEARN.runFirst = LEARN.runTotal = 0;
  const resume = loadProgress();
  LEARN.on = true;
  LEARN.savedLoop = S.loop;
  LEARN.savedSel = S.sel;
  S.loop = false;
  setLearnButtons();
  if (startAt !== null) { goToStep(startAt); return; }
  LEARN.i = resume < 0 ? 0 : resume;
  const doneCount = LEARN.done.size;
  const intro = doneCount && resume >= 0
    ? `Kaldığın yerden devam ediyoruz: ${LEARN.i + 1}. adım. ${doneCount} adımı zaten geçtin. İstersen aşağıdaki adımlardan ya da zaman şeridindeki Roma rakamlarından istediğin kısmı seçebilirsin.`
    : `${LEARN.steps.length} adımda öğreneceğiz. Her adımda önce ben çalarım, sonra sıra sende; %80 doğru çalarsan adım geçilir. İstediğin an aşağıdaki adımlardan ya da zaman şeridindeki Roma rakamlarından başka bir kısma geçebilirsin.`;
  if (resume < 0) LEARN.done.clear();                     // hepsi bitmişti: yeniden başla
  drawSteps();
  setMascot("guide", intro);
  LEARN.timer = setTimeout(runStep, 2200);
}

function stopLearn(message) {
  clearTimeout(LEARN.timer);
  const was = LEARN.on;
  LEARN.on = false;
  LEARN.phase = null;
  if (LIVE.mode) stopLive();
  if (S.playing) pause();
  if (was) {
    S.loop = LEARN.savedLoop;
    S.sel = LEARN.savedSel;          // öğrenciye kendi seçimini geri ver
    showSelection();
    S.pos = range()[0];
    render();
  }
  setLearnButtons();
  if (LEARN.steps.length) drawSteps();
  if (message) setMascot("idle", message);
}

/* Öğrencinin seçtiği adıma geç: o an ne oluyorsa (dinletme, dinleme) kes ve yeniden başla. */
function goToStep(k) {
  if (k < 0 || k >= LEARN.steps.length) return;
  clearTimeout(LEARN.timer);
  LEARN.phase = "switch";
  if (LIVE.mode) stopLive();
  if (S.playing) pause();
  LEARN.i = k;
  runStep(true);
}

/* Zaman şeridinde bir kısma dokunulunca: o kısmın tek başına çalışıldığı adım. */
function goToSection(sec) {
  let k = LEARN.steps.findIndex(([a, b]) => a === sec && b === sec);
  if (k < 0) {
    setMascot("guide", `${roman(sec + 1)}. kısım bu çalışmanın dışında. Öğrenmeyi bitirip o kısmı seçersen onu da çalışabiliriz.`, 3500);
    return;
  }
  goToStep(k);
}

function selectStep() {
  const [a, b] = LEARN.steps[LEARN.i];
  S.sel = [a, b];
  showSelection();
  S.pos = range()[0];
  render();
}

function runStep(chosen = false) {
  if (!LEARN.on) return;
  selectStep();
  drawSteps();
  saveProgress();
  const step = LEARN.steps[LEARN.i];
  const merged = step[0] !== step[1];
  const again = LEARN.done.has(LEARN.i) ? " Bu adımı daha önce geçmiştin; tekrar iyi gelir." : "";
  const text = merged
    ? `${chosen ? "Seçtiğin adım" : `${LEARN.i + 1}. adım`}: ${stepLabel(step)}. Şimdi birleştiriyoruz; bu kısımları art arda dinle.`
    : `${chosen ? "Seçtiğin kısım" : `${LEARN.i + 1}. adım`}: ${roman(step[0] + 1)}. Önce beni dinle, sapta parlayan yerlere bak.`;
  setMascot("guide", text + again);
  demo();
}

async function demo() {
  LEARN.phase = "demo";
  if (S.playing) pause();
  S.pos = range()[0];
  await togglePlay();
}

function startTry() {
  if (!LEARN.on) return;
  LEARN.phase = "switch";          // kendi kapattığımız mikrofon öğrenmeyi durdurmasın
  if (S.playing) pause();
  document.querySelectorAll(".blk.missed").forEach(e => e.classList.remove("missed"));
  S.pos = range()[0];
  render();
  if (LIVE.mode) stopLive();
  LEARN.phase = "try";
  setMascot("listening", `Sıra sende! ${stepLabel(LEARN.steps[LEARN.i])}. kısmı baştan çal. Notaları tek tek bekliyorum, acele etme.`);
  startLive("practice");
}

function finishAll() {
  const overall = LEARN.runTotal ? LEARN.runFirst / LEARN.runTotal : 0;
  const songStars = overall >= 0.95 ? 3 : overall >= 0.85 ? 2 : 1;
  gainXP(100);
  LEARN.on = false;
  LEARN.phase = null;
  S.loop = LEARN.savedLoop;
  setLearnButtons();
  drawSteps();
  setMascot("celebrate", `Bravo! Bütün adımları geçtin${LEARN.runTotal ? `; bu çalışmada notaların %${Math.round(overall * 100)} kadarını ilk seferde doğru çaldın` : ""}. Şimdi Çal'a basıp eserin tamamını birlikte dinleyelim.`);
  if (LEARN.full && S.songId) songCompleted(S.songId, songStars);
  else toast("Aralık tamam!", "Seçtiğin kısımları baştan sona öğrendin. +100 puan.");
}

function onResult({ total, first, tried }) {
  LEARN.phase = "result";
  const acc = total ? first / total : 0;
  const pct = Math.round(acc * 100);
  LEARN.runFirst += first;
  LEARN.runTotal += total;
  if (acc >= PASS) {
    const stars = starsFor(acc);
    const gained = first * 10 + 20 + (stars === 3 ? 10 : 0);
    gainXP(gained);
    if (acc >= 1) award("kusursuz");
    LEARN.done.add(LEARN.i);
    const next = nextUndone(-1);        // adımlar öğretim sırasıyla dizili: ilk öğrenilmemiş adıma dön
    saveProgress();
    drawSteps();
    if (next < 0) { finishAll(); return; }
    const jump = next !== LEARN.i + 1 ? ` Şimdi henüz geçmediğin ${stepLabel(LEARN.steps[next])} adımına dönüyoruz.` : " Sıradaki adıma geçiyoruz.";
    setMascot("celebrate", `${"★".repeat(stars)}${"☆".repeat(3 - stars)} %${pct} doğru! +${gained} puan.${jump}`);
    LEARN.timer = setTimeout(() => { LEARN.i = next; runStep(); }, 2200);
  } else {
    tried.forEach(id => $("b" + id)?.classList.add("missed"));
    const names = [...new Set(S.notes.filter(n => tried.includes(n.id)).map(n => n.name))];
    setMascot("guide", `%${pct} doğru; geçmek için %${PASS * 100} gerekiyor. `
      + (names.length ? `Zorlandığın notalar kırmızı çerçeveli: ${names.join(", ")}. ` : "")
      + "Pes etmek yok: bir daha dinleyip deneyelim. İstersen başka bir kısım da seçebilirsin.");
    LEARN.timer = setTimeout(runStep, 3400);
  }
}

/* ---------- Olaylar ---------- */
$("blockMerge").checked = store.get("blockMerge", true);
$("blockMerge").onchange = e => store.set("blockMerge", e.target.checked);
$("learnBtn").onclick = () => (LEARN.on ? stopLearn("Öğrenme durdu. İlerlemen kaydedildi, istediğinde kaldığın yerden devam ederiz.") : startLearn());
$("learnReplay").onclick = () => { if (LEARN.on) { clearTimeout(LEARN.timer); LEARN.phase = "demo"; if (LIVE.mode) stopLive(); selectStep(); demo(); } };
$("learnSkip").onclick = () => { if (LEARN.on) { clearTimeout(LEARN.timer); startTry(); } };
$("learnReset").onclick = () => {
  if (!LEARN.on) return;
  LEARN.done.clear();
  saveProgress();
  goToStep(0);
};

// Adım çipine dokun: öğrenme açıksa o adıma geç, kapalıysa o adımdan başlat.
$("steps").addEventListener("click", e => {
  const b = e.target.closest("button[data-k]");
  if (!b) return;
  const k = +b.dataset.k;
  if (LEARN.on) goToStep(k);
  else startLearn(k);
});

// Öğrenme sırasında zaman şeridine dokunmak öğrenmeyi durdurmaz: seçilen kısma geçer.
$("track").addEventListener("click", e => {
  if (!LEARN.on) return;
  const sec = e.target.closest(".sec"), blk = e.target.closest(".blk");
  if (!sec && !blk) return;
  e.stopImmediatePropagation();
  if (sec) goToSection(+sec.dataset.i);
  else {
    const id = S.notes[+blk.dataset.i].id;
    const k = S.sections.findIndex(s => s.noteIds.includes(id));
    if (k >= 0) goToSection(k);
  }
}, true);

document.addEventListener("cello:ended", () => {
  if (LEARN.on && LEARN.phase === "demo") LEARN.timer = setTimeout(startTry, 500);
});
document.addEventListener("cello:practice-done", e => {
  if (LEARN.on && LEARN.phase === "try") onResult(e.detail);
});
document.addEventListener("cello:live-stopped", () => {
  if (LEARN.on && LEARN.phase === "try") stopLearn("Mikrofon kapandı, öğrenmeyi durdurdum. İlerlemen kaydedildi.");
});
document.addEventListener("cello:jump", () => {
  if (LEARN.on) stopLearn("Kendi seçimini yaptın, öğrenmeyi durdurdum. İlerlemen kaydedildi.");
});
document.addEventListener("cello:song", () => {
  if (LEARN.on) stopLearn("Yeni parça yüklendi.");
  LEARN.steps = [];
  $("steps").hidden = true;
});
