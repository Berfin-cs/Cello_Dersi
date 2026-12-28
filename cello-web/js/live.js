"use strict";
/* Faz 2: mikrofonla çalışma ve akort. app.js'teki S, audio, voice, render, range, how kullanılır. */
const LIVE = {
  eng: null, chain: Promise.resolve(), pending: 0, stream: null, node: null,
  mode: null,                       // "practice" | "tune" | null
  seq: 0, target: null, tol: store.get("tol", 30),
  wrongRun: 0, tried: new Set(), done: new Map(), advancing: false,
};

function liveMsg(text, cls = "") {
  $("liveMsg").textContent = pretty(text);
  $("liveMsg").className = "live-msg " + cls;
}

/* ---------- Mikrofon ---------- */
function showLevel(chunk) {
  let sum = 0;
  for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
  const db = 10 * Math.log10(sum / chunk.length + 1e-12);
  $("levelBar").style.width = Math.max(0, Math.min(100, (db + 60) * 2)) + "%";
}

async function micOpen() {
  await audio();
  if (LIVE.stream) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    liveMsg("Bu tarayıcı mikrofona erişemiyor. Mikrofon yalnız güvenli (https) bağlantıda çalışır.", "bad");
    return false;
  }
  try {
    // Konuşma için yapılan işlemler uzun çello sesini bozar, kapatıyoruz.
    LIVE.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch {
    liveMsg("Mikrofona izin verilmedi. Adres çubuğundaki simgeden izin verip tekrar dene.", "bad");
    return false;
  }
  await ctx.audioWorklet.addModule("js/mic-worklet.js");
  const src = ctx.createMediaStreamSource(LIVE.stream);
  LIVE.node = new AudioWorkletNode(ctx, "mic-chunker");
  const sink = ctx.createGain();
  sink.gain.value = 0;                                   // mikrofonu hoparlöre verme
  src.connect(LIVE.node).connect(sink).connect(ctx.destination);
  LIVE.node.port.onmessage = e => {
    const chunk = e.data;
    showLevel(chunk);
    if (!LIVE.mode || !LIVE.eng) return;
    // Uygulama kendisi ses çıkarırken sessizlik ver: yankıyı notan sanmasın.
    const muted = S.playing || performance.now() < micMuteUntil;
    feedAudio(muted ? new Float32Array(chunk.length) : chunk);
  };
  return true;
}

/* Ses parçaları ve hedef değişiklikleri tek bir sırada işlenir (sunucudaki WebSocket sırası gibi). */
function enqueue(job) {
  LIVE.pending += 1;
  LIVE.chain = LIVE.chain.then(job).catch(e => {
    console.error(e);
    if (LIVE.mode) { stopLive(); liveMsg("Ses işlenirken bir hata oldu. Sayfayı yenileyip tekrar dene.", "bad"); }
  }).finally(() => { LIVE.pending -= 1; });
}
function feedAudio(chunk) {
  if (LIVE.pending > 12) return;                         // yavaş cihaz: birikmeyi önle
  const eng = LIVE.eng;
  enqueue(async () => {
    const out = eng.ev.feed(await eng.lp.push(chunk));
    if (out) onReading(out);
  });
}

/* Perde modelini (tarayıcıda) hazırlar: ilk seferde ~15 MB indirilir, sonra önbellekten gelir. */
async function engine() {
  if (LIVE.eng) return;
  if (!SwiftF0Web.isLoaded || !SwiftF0Web.isLoaded()) liveMsg("Yapay zekâ modeli yükleniyor… (yalnız ilk seferde birkaç saniye sürer)");
  await SwiftF0Web.load();
  LIVE.eng = { lp: new SwiftF0Web.LivePitch(ctx.sampleRate), ev: new CelloCore.Evaluator(LIVE.tol) };
  LIVE.chain = Promise.resolve();
}

function sendTarget(note) {
  LIVE.seq += 1;
  LIVE.target = note;
  if (!LIVE.eng) return;
  const n = note && { id: note.id, midi: note.midi, name: note.name, string: note.string, finger: note.finger, kind: note.kind };
  const seq = LIVE.seq, ev = LIVE.eng.ev;
  enqueue(() => ev.setTarget(n, seq));
}

/* ---------- Gösterge ---------- */
/* Antika kadran: ±50 sent, ±60 dereceye karşılık gelir. Mil (120,128), yarıçap 100. */
const DEG_PER_CENT = 1.2;
const dialPoint = (deg, r) => {
  const a = deg * Math.PI / 180;
  return [(120 + r * Math.sin(a)).toFixed(1), (128 - r * Math.cos(a)).toFixed(1)];
};
(function drawTicks() {
  let h = "";
  for (let c = -50; c <= 50; c += 10) {
    const major = c % 50 === 0, [x1, y1] = dialPoint(c * DEG_PER_CENT, major ? 86 : 92), [x2, y2] = dialPoint(c * DEG_PER_CENT, 100);
    h += `<line class="${major ? "major" : ""}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    if (major) { const [tx, ty] = dialPoint(c * DEG_PER_CENT, 72); h += `<text x="${tx}" y="${+ty + 4}">${c > 0 ? "+" : ""}${c}</text>`; }
  }
  $("ticks").innerHTML = h;
})();
function needle(c, state) {
  const deg = c === null || c === undefined ? 0 : Math.max(-52, Math.min(52, c)) * DEG_PER_CENT;
  $("needle").style.transform = `rotate(${deg}deg)`;
  $("dial").dataset.state = state || "";
}
function setBand(cents) {
  const [x1, y1] = dialPoint(-cents * DEG_PER_CENT, 100), [x2, y2] = dialPoint(cents * DEG_PER_CENT, 100);
  $("band").setAttribute("d", `M${x1} ${y1}A100 100 0 0 1 ${x2} ${y2}`);
}
function heard(midi) {
  document.querySelectorAll(".spot.heard").forEach(e => e.classList.remove("heard"));
  if (midi !== null && midi !== undefined) $("p" + midi)?.classList.add("heard");
}

/* ---------- Mod açma / kapama ---------- */
function setButtons() {
  $("practiceBtn").setAttribute("aria-pressed", String(LIVE.mode === "practice"));
  $("practiceBtn").querySelector("span").textContent = LIVE.mode === "practice" ? "Dinlemeyi durdur" : "Mikrofonla çal";
  $("tuneBtn").setAttribute("aria-pressed", String(LIVE.mode === "tune"));
  $("hearBtn").hidden = LIVE.mode !== "practice";
}

async function startLive(mode) {
  if (LIVE.mode === mode) { stopLive(); liveMsg("Dinleme durdu."); return; }
  if (S.playing) pause();
  $("livePanel").hidden = false;
  liveMsg("Mikrofon açılıyor…");
  if (!(await micOpen())) return;
  try { await engine(); } catch {
    liveMsg("Yapay zekâ modeli yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.", "bad");
    return;
  }
  LIVE.mode = mode;
  setButtons();
  needle(null);
  if (mode === "practice") {
    setBand(LIVE.tol);
    LIVE.tried.clear(); LIVE.done.clear(); LIVE.wrongRun = 0;
    document.querySelectorAll(".blk.ok").forEach(e => e.classList.remove("ok", "retry"));
    document.dispatchEvent(new Event("cello:listening"));
    retarget();
  } else {
    setBand(5);
    sendTarget(null);
    liveMsg("Bir boş teli çal: hiçbir yere basmadan yayı çek.");
    $("liveStats").textContent = "Yeşil bölge ±5 sent. Boş teller birbirine tam beşliyle akortlanır.";
  }
}

function stopLive() {
  LIVE.mode = null;
  LIVE.advancing = false;
  sendTarget(null);
  setButtons();
  heard(null);
  needle(null);
  document.dispatchEvent(new Event("cello:live-stopped"));
}

/* ---------- Pratik akışı ---------- */
function practiceNotes() {
  const [lo, hi] = range();
  return S.notes.filter(n => n.playable && n.start >= lo - 1e-6 && n.start < hi - 1e-6);
}

function updateStats() {
  const all = practiceNotes().length;
  $("liveStats").textContent = `${LIVE.done.size} / ${all} nota tamam. Doğru notayı kısa bir an sabit tutunca sıradakine geçerim.`;
}

function retarget() {
  const n = practiceNotes().find(m => m.start + m.duration > S.pos + 1e-6);
  if (!n) { finish(); return; }
  if (Math.abs(S.pos - n.start) > 1e-6) { S.pos = n.start; render(); }
  sendTarget(n);
  LIVE.wrongRun = 0;
  needle(null);
  heard(null);
  liveMsg(`${n.name} çal. ${how(n)}`);
  updateStats();
}

function passNote() {
  const n = LIVE.target;
  const first = !LIVE.tried.has(n.id);
  LIVE.done.set(n.id, first);
  document.dispatchEvent(new CustomEvent("cello:note", { detail: { first } }));
  $("b" + n.id)?.classList.add("ok");
  if (!first) $("b" + n.id)?.classList.add("retry");
  updateStats();
  const next = practiceNotes().find(m => m.start > n.start + 1e-6);
  LIVE.advancing = true;
  setTimeout(() => {                                     // "Harika" mesajı bir an görünsün
    LIVE.advancing = false;
    if (LIVE.mode !== "practice" || LIVE.target !== n) return;
    if (!next) { finish(); return; }
    S.pos = next.start;
    render();
    retarget();
  }, 350);
}

function finish() {
  const total = LIVE.done.size;
  const first = [...LIVE.done.values()].filter(Boolean).length;
  const tried = [...LIVE.done].filter(([, ok]) => !ok).map(([id]) => id);
  document.dispatchEvent(new CustomEvent("cello:practice-done", { detail: { total, first, tried } }));
  stopLive();
  S.pos = range()[0];
  render();
  liveMsg(total ? `Bitti! ${total} notanın ${first} tanesini ilk denemede doğru çaldın.` : "Bu aralıkta çalınacak nota yok.", "good");
}

function onReading(r) {
  if (!LIVE.mode || r.seq !== LIVE.seq) return;
  const fb = r.feedback;
  if (LIVE.mode === "tune") {
    if (!fb || fb.code === "FAR") { needle(null); heard(null); if (fb) liveMsg(fb.message); return; }
    heard({ C: 36, G: 43, D: 50, A: 57 }[fb.string]);
    needle(fb.cents, Math.abs(fb.cents) <= 5 ? "ok" : "off");
    if (Math.abs(fb.cents) <= 5) document.dispatchEvent(new CustomEvent("cello:tuned", { detail: { string: fb.string } }));
    liveMsg(fb.message, Math.abs(fb.cents) <= 5 ? "good" : "");
    return;
  }
  if (LIVE.advancing) return;
  if (r.waitingGap) {
    liveMsg(`Aynı nota tekrar: yayı değiştirip ${LIVE.target.name} notasını yeniden çal.`);
    needle(null);
    return;
  }
  if (r.holdingPrev) { needle(null); return; }             // önceki nota hâlâ sürüyor: bekle
  if (!fb) { needle(null); heard(null); return; }          // sessizlik: son mesaj kalsın
  heard(r.midi);
  const wrong = fb.code === "WRONG_NOTE" || fb.code === "WRONG_OCTAVE";
  needle(fb.cents, fb.code === "OK" ? "ok" : wrong ? "wrong" : fb.code === "TOO_QUIET" ? "" : "off");
  liveMsg(fb.message, fb.code === "OK" ? "good" : fb.code === "TOO_QUIET" ? "" : "bad");
  if (fb.code === "OK" || fb.code === "TOO_QUIET") LIVE.wrongRun = 0;
  else if (++LIVE.wrongRun >= 3) LIVE.tried.add(LIVE.target.id);   // ~150 ms süren hata denemeden sayılır
  document.dispatchEvent(new CustomEvent("cello:feedback", { detail: { code: fb.code, passed: r.passed } }));
  if (r.passed) passNote();
}

/* ---------- Olaylar ---------- */
$("practiceBtn").onclick = () => startLive("practice");
$("tuneBtn").onclick = () => startLive("tune");
$("hearBtn").onclick = async () => {
  if (!LIVE.target) return;
  await audio();
  voice(LIVE.target.midi, ctx.currentTime + 0.02, 1.2);
};
$("tol").value = LIVE.tol;
$("tolVal").textContent = `±${LIVE.tol} sent`;
$("tol").oninput = e => {
  LIVE.tol = +e.target.value;
  store.set("tol", LIVE.tol);
  $("tolVal").textContent = `±${LIVE.tol} sent`;
  if (LIVE.mode === "practice") setBand(LIVE.tol);
  if (LIVE.eng) { const ev = LIVE.eng.ev, tol = Math.min(60, Math.max(5, LIVE.tol)); enqueue(() => { ev.tolerance = tol; }); }
};
document.addEventListener("cello:jump", () => { if (LIVE.mode === "practice") retarget(); });
document.addEventListener("cello:song", () => { if (LIVE.mode) { stopLive(); liveMsg("Yeni parça yüklendi."); } });
document.addEventListener("cello:play", () => { if (LIVE.mode) { stopLive(); liveMsg("Dinleme, çalma sırasında durdu."); } });
document.addEventListener("keydown", e => {
  if (e.target.closest("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.toLowerCase() === "m") startLive("practice");
});
