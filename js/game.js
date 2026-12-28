"use strict";
/* Oyun katmanı: puan, lonca unvanları, günlük hedef, mum (seri), kombo, yıldızlar, nişanlar, konser yolu. */
const RANKS = [["Çırak", 0], ["Kalfa", 150], ["Usta", 500], ["Virtüöz", 1200], ["Maestro", 2500]];
const DAILY_GOAL = 60;
const MEDALS = {
  "ilk-nota":   ["♪", "İlk Nota", "Mikrofonla ilk notanı doğru çaldın.", "--D"],
  "akort":      ["♮", "Akort Ustası", "Bir teli ±5 sent içinde akortladın.", "--G"],
  "kusursuz":   ["★", "Kusursuz Adım", "Bir öğrenme adımını %100 doğru geçtin.", "--C"],
  "kombo":      ["X", "Onluk Kombo", "Art arda 10 notayı ilk denemede doğru çaldın.", "--A"],
  "seri":       ["III", "Üç Mum", "Üç gün art arda çalıştın.", "--C"],
  "ilk-eser":   ["I", "Opus 1", "İlk parçanı baştan sona öğrendin.", "--D"],
  "repertuvar": ["M", "Repertuvar", "Konser yolundaki bütün parçaları bitirdin.", "--A"],
  "kayit":      ["♫", "Kulak Misafiri", "Bir ses kaydından notaları çıkardın.", "--G"],
};
const GAME = { combo: 0, library: [], fanQueue: [] };
const dayStr = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("sv"); };

document.querySelector("svg defs").insertAdjacentHTML("beforeend", `
  <radialGradient id="medalGold" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#f6e3a4"/><stop offset=".55" stop-color="#c9a14a"/><stop offset="1" stop-color="#7d5d1a"/></radialGradient>`);

/* ---------- Çizimler ---------- */
function medalSvg(id) {
  const [glyph, , , color] = MEDALS[id];
  const size = glyph.length > 1 ? 15 : 22;
  return `<svg viewBox="0 0 62 76" aria-hidden="true">
    <path d="M17 0h12l6 28H23z" fill="var(${color})"/><path d="M45 0H33l-6 28h12z" fill="var(${color})" opacity=".75"/>
    <circle cx="31" cy="48" r="24" fill="url(#medalGold)" stroke="#7d5d1a" stroke-width="1.5"/>
    <circle cx="31" cy="48" r="18.5" fill="none" stroke="#7d5d1a" stroke-width="1" stroke-dasharray="2 2"/>
    <text x="31" y="${48 + size * 0.36}" text-anchor="middle" font-family="IM Fell English, Georgia, serif" font-size="${size}" fill="#3b2a0c">${glyph}</text></svg>`;
}
const starRow = (n, total = 3) => Array.from({ length: total }, (_, i) => `<span class="${i < n ? "on" : ""}">${i < n ? "★" : "☆"}</span>`).join("");

/* ---------- Bildirimler ---------- */
function toast(title, text, icon = "") {
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `${icon}<div><b>${title}</b>${text}</div>`;
  $("toasts").appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 450); }, 4200);
}

function xpPop(n) {
  const r = $("points").getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "xp-pop";
  el.textContent = `+${n}`;
  el.style.left = r.left + "px";
  el.style.top = r.top - 6 + "px";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1200);
}

function fanfare(opts) {
  if ($("fanfare").open) { GAME.fanQueue.push(opts); return; }      // kutlamalar sırayla gelir
  const { kicker, title, text, stars = 0 } = opts;
  $("fanKicker").textContent = kicker;
  $("fanTitle").textContent = title;
  $("fanText").textContent = text;
  $("fanStars").innerHTML = stars ? starRow(stars) : "";
  const conf = $("confetti");
  conf.innerHTML = Array.from({ length: 28 }, () => {
    const g = ["♪", "♫", "★", "♩"][Math.floor(Math.random() * 4)];
    return `<span style="left:${Math.random() * 100}%;animation-duration:${2.2 + Math.random() * 2}s;animation-delay:${Math.random() * .8}s;font-size:${16 + Math.random() * 16}px">${g}</span>`;
  }).join("");
  $("fanfare").showModal();
}
$("fanfare").addEventListener("close", () => {
  if (GAME.fanQueue.length) setTimeout(() => fanfare(GAME.fanQueue.shift()), 250);
});

/* ---------- Puan, unvan, günlük hedef, mum ---------- */
const rankIndex = xp => RANKS.reduce((k, [, min], i) => (xp >= min ? i : k), 0);

function streakState() {
  const st = store.get("streak", { day: null, count: 0 });
  const today = st.day === dayStr(), alive = today || st.day === dayStr(-1);
  return { count: alive ? st.count : 0, today };
}

function renderHud(bump = false) {
  const xp = store.get("points", 0), k = rankIndex(xp);
  const [title, min] = RANKS[k], next = RANKS[k + 1];
  $("rankTitle").textContent = title;
  $("points").textContent = xp;
  $("xpNext").textContent = next ? `/ ${next[1]}` : "";
  $("xpFill").style.width = next ? `${((xp - min) / (next[1] - min)) * 100}%` : "100%";
  const daily = store.get("daily", { day: null, xp: 0 }), dxp = daily.day === dayStr() ? daily.xp : 0;
  $("goalText").textContent = `${Math.min(dxp, DAILY_GOAL)}/${DAILY_GOAL}`;
  $("goalRing").style.strokeDashoffset = 94.2 * (1 - Math.min(1, dxp / DAILY_GOAL));
  document.querySelector(".goal").classList.toggle("done", dxp >= DAILY_GOAL);
  const st = streakState();
  $("streak").textContent = st.count;
  document.querySelector(".candle").classList.toggle("lit", st.today);
  $("medalCount").textContent = `${store.get("medals", []).length}/${Object.keys(MEDALS).length}`;
  if (bump) [".rank", ".goal", ".candle"].forEach(s => {
    const el = document.querySelector(s); el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
  });
}

function gainXP(n) {
  if (n <= 0) return;
  const before = store.get("points", 0);
  store.set("points", before + n);
  const daily = store.get("daily", { day: null, xp: 0 });
  const prevDaily = daily.day === dayStr() ? daily.xp : 0;
  store.set("daily", { day: dayStr(), xp: prevDaily + n });
  const st = store.get("streak", { day: null, count: 0 });          // puan kazanmak = o gün çalıştın
  if (st.day !== dayStr()) {
    st.count = st.day === dayStr(-1) ? st.count + 1 : 1;
    st.day = dayStr();
    store.set("streak", st);
    if (st.count >= 3) award("seri");
  }
  xpPop(n);
  renderHud(true);
  if (prevDaily < DAILY_GOAL && prevDaily + n >= DAILY_GOAL) {
    toast("Günlük hedef tamam!", "Bugünkü 60 puanını topladın. Mumun yanıyor.");
  }
  const k0 = rankIndex(before), k1 = rankIndex(before + n);
  if (k1 > k0) {
    const text = `Loncada bir basamak yükseldin. ${RANKS[k1 + 1] ? `Sıradaki unvan ${RANKS[k1 + 1][0]}: ${RANKS[k1 + 1][1]} puan.` : "Artık sen de bir Maestro'sun!"}`;
    if (typeof LEARN !== "undefined" && LEARN.on) toast(`Yeni unvan: ${RANKS[k1][0]}`, text);   // dersi bölme
    else setTimeout(() => fanfare({ kicker: "Yeni unvan", title: RANKS[k1][0], text }), 900);
  }
}

function award(id) {
  const have = store.get("medals", []);
  if (have.includes(id) || !MEDALS[id]) return;
  store.set("medals", [...have, id]);
  const [, name, desc] = MEDALS[id];
  toast(`Yeni nişan: ${name}`, desc, medalSvg(id));
  renderHud();
}

function showMedals() {
  const have = store.get("medals", []);
  $("medalGrid").innerHTML = Object.entries(MEDALS).map(([id, [, name, desc]]) =>
    `<div class="medal${have.includes(id) ? "" : " locked"}">${medalSvg(id)}<b>${name}</b><span>${desc}</span></div>`).join("");
  $("medalsDlg").showModal();
}

/* ---------- Konser yolu ---------- */
function decorateJourney() {
  const stars = store.get("stars", {}), open = store.get("unlockAll", false);
  GAME.library.forEach((s, i) => {
    const btn = document.querySelector(`.stop[data-id="${s.id}"]`);
    if (!btn) return;
    const prev = GAME.library[i - 1];
    const locked = !open && i > 0 && !(stars[prev.id] > 0);
    btn.classList.toggle("locked", locked);
    btn.title = locked ? `Kilitli: önce "${prev.title}" parçasını adım adım öğren.` : s.title;
    btn.querySelector(".stars").innerHTML = starRow(stars[s.id] || 0);
  });
  $("unlockAll").textContent = open ? "Öğretmen: kilitleri geri getir" : "Öğretmen: tüm parçaların kilidini aç";
}

function songCompleted(id, stars) {
  const all = store.get("stars", {});
  const best = Math.max(all[id] || 0, stars);
  all[id] = best;
  store.set("stars", all);
  award("ilk-eser");
  if (GAME.library.length && GAME.library.every(s => all[s.id] > 0)) award("repertuvar");
  decorateJourney();
  const i = GAME.library.findIndex(s => s.id === id);
  const next = GAME.library[i + 1];
  fanfare({
    kicker: "Bravo!", title: GAME.library[i]?.title || "Parça tamam", stars,
    text: next ? `Konser yolunda "${next.title}" parçasının kilidi açıldı.` : "Konser yolunun sonuna geldin. Repertuvarın tamam!",
  });
}

/* ---------- Olaylar ---------- */
const _markSong = markSong;
markSong = id => { _markSong(id); S.songId = id; };                  // hangi parçadayız

document.addEventListener("cello:library", e => { GAME.library = e.detail; decorateJourney(); });
$("songs").addEventListener("click", e => {
  const b = e.target.closest(".stop");
  if (b && b.classList.contains("locked")) {
    e.stopImmediatePropagation();
    const i = GAME.library.findIndex(s => s.id === b.dataset.id);
    setMascot("guide", `Sabır, genç müzisyen! "${GAME.library[i].title}" için önce "${GAME.library[i - 1].title}" parçasını adım adım öğrenip en az bir yıldız almalısın.`, 3500);
  }
}, true);
$("unlockAll").onclick = () => { store.set("unlockAll", !store.get("unlockAll", false)); decorateJourney(); };
$("medalsBtn").onclick = showMedals;

document.addEventListener("cello:note", e => {
  award("ilk-nota");
  if (e.detail.first) GAME.combo += 1; else GAME.combo = 0;
  const box = $("combo");
  box.hidden = GAME.combo < 3;
  if (GAME.combo >= 3) {
    $("comboN").textContent = `×${GAME.combo}`;
    box.classList.remove("pop"); void box.offsetWidth; box.classList.add("pop");
  }
  if (GAME.combo >= 10) award("kombo");
  const learningNow = typeof LEARN !== "undefined" && LEARN.on;
  const xp = (learningNow ? 0 : e.detail.first ? 3 : 1) + (GAME.combo >= 5 ? 2 : 0);   // öğrenmede adım sonunda puan verilir
  gainXP(xp);
});
document.addEventListener("cello:tuned", () => award("akort"));
document.addEventListener("cello:song", () => {
  GAME.combo = 0;
  $("combo").hidden = true;
  if (!$("bpmFix").hidden) award("kayit");
});
renderHud();
