"use strict";
const $ = id => document.getElementById(id);
const STRINGS = ["C", "G", "D", "A"];
const LANES = ["A", "D", "G", "C"];                 // şeritte ince tel üstte
const TR = { C: "Do", G: "Sol", D: "Re", A: "La" };
const OPEN = { C: 36, G: 43, D: 50, A: 57 };
const NAMES = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const pretty = s => String(s).replace(/#/g, "♯");                       // diyez işareti
const roman = n => [["M", 1000], ["CM", 900], ["D", 500], ["CD", 400], ["C", 100], ["XC", 90], ["L", 50], ["XL", 40],
  ["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]].reduce((s, [r, v]) => { while (n >= v) { s += r; n -= v; } return s; }, "");
const FINGER = [0, 1, 1, 2, 3, 4, 4];
const TOP = { C: 98, G: 170, D: 242, A: 314 }, BOT = { C: 76, G: 160, D: 252, A: 336 };
const PEGX = i => 189 + i * 8;                       // tellerin burgu kutusundaki ucu
const PX = 88;                                     // şeritte saniye başına piksel

// Gerçek tel oranı: üst eşikten uzaklık = L * (1 - 2^(-n/12))
const y = n => n === 0 ? 28 : 56 + 1050 * (1 - 2 ** (-n / 12));
const x = (s, yy) => yy < 50    // eşiğin üstünde: tel burguya doğru eğik gider
  ? TOP[s] + (PEGX(STRINGS.indexOf(s)) - TOP[s]) * (50 - yy) / (50 - PEGS[s][0])
  : TOP[s] + (BOT[s] - TOP[s]) * (yy - 50) / 740;

const store = {
  get(k, d) { try { const v = localStorage.getItem("cello." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cello." + k, JSON.stringify(v)); } catch { /* özel pencere */ } },
};

const S = {
  notes: [], beats: [], sections: [], total: 0, bpm: 120, bar: 4,
  pos: 0, playing: false, sel: null,
  rate: store.get("rate", 1), loop: store.get("loop", false),
  metro: store.get("metro", false), countIn: store.get("countIn", true),
};

/* ---------- Sap ---------- */
const PEGS = { C: [-14, "L"], G: [-40, "R"], D: [-64, "L"], A: [-88, "R"] };   // burgu yüksekliği, hangi yanda

function scrollPath(cx, cy, r0, turns) {        // salyangozun arşimet sarmalı
  let d = "";
  for (let i = 0; i <= 120; i++) {
    const t = i / 120, a = t * turns * 2 * Math.PI, r = r0 * (1 - 0.82 * t);
    d += `${i ? "L" : "M"}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  }
  return d;
}

function drawHead() {
  let h = `<g transform="translate(46 0)"><path d="M108 52 L126 -100 Q160 -112 194 -100 L212 52 Z" fill="url(#maple)" stroke="var(--gold)" stroke-width="1.5"/>
    <path d="M126 44 L138 -92 Q160 -100 182 -92 L194 44 Z" fill="#1a0c06" opacity=".85"/>
    <circle cx="160" cy="-122" r="27" fill="url(#maple)" stroke="var(--gold)" stroke-width="1.5"/>
    <path d="${scrollPath(160, -122, 24, 2.6)}" fill="none" stroke="#3b1607" stroke-width="3.2" stroke-linecap="round"/>
    <path d="${scrollPath(160, -122, 24, 2.6)}" fill="none" stroke="#e7a35c" stroke-width="1" opacity=".6" transform="translate(-1 -1)"/></g>`;
  STRINGS.forEach((s, i) => {                     // teller eşikten burgulara iner
    const [py] = PEGS[s];
    h += `<line x1="${TOP[s]}" y1="50" x2="${PEGX(i)}" y2="${py}" stroke="var(--${s})" stroke-width="${2.6 - i * 0.5}" opacity=".9"/>`;
  });
  Object.entries(PEGS).forEach(([s, [py, side]]) => {
    const left = side === "L", x0 = left ? 118 : 294;
    h += `<line x1="${left ? 174 : 238}" y1="${py}" x2="${x0 + (left ? 18 : -18)}" y2="${py}" stroke="#120806" stroke-width="7" stroke-linecap="round"/>
      <path d="M${x0 + (left ? 18 : -18)} ${py} q${left ? -10 : 10} -16 ${left ? -26 : 26} -10 q${left ? -8 : 8} 10 0 20 q${left ? 16 : -16} 6 ${left ? 26 : -26} -10 z" fill="#1c0e08" stroke="var(--gold)" stroke-width="1"/>
      <circle cx="${x0 + (left ? 18 : -18)}" cy="${py}" r="3.2" fill="var(--gold)"/>`;
  });
  return h;
}

function drawBoard() {
  let h = `<defs><linearGradient id="wood" x1="0" x2="1">
    <stop offset="0" stop-color="#0d0907"/><stop offset=".5" stop-color="#2a1f19"/><stop offset="1" stop-color="#0d0907"/></linearGradient>
    <linearGradient id="maple" x1="0" x2="1"><stop offset="0" stop-color="#6e2a0e"/><stop offset=".45" stop-color="#c06a2b"/><stop offset="1" stop-color="#5a200a"/></linearGradient></defs>
    ${drawHead()}
    <polygon points="64,50 348,50 374,790 38,790" fill="url(#wood)" stroke="var(--gold)" stroke-width="1"/>
    <rect x="62" y="45" width="288" height="9" rx="2" fill="#efe2c4"/>
    <path class="bracket" d="M30 ${y(1) - 14} H22 V${y(6) + 14} H30"/>
    <text class="region" transform="translate(14 ${(y(1) + y(6)) / 2}) rotate(-90)">Başlangıç bölgesi</text>
    <path class="bracket" d="M26 ${y(7) - 10} H18 V${y(19) + 10} H26"/>
    <text class="region" id="upperLabel" transform="translate(10 ${(y(7) + y(19)) / 2}) rotate(-90)">Üst bölge</text>`;
  STRINGS.forEach((s, i) => {
    h += `<line x1="${TOP[s]}" y1="50" x2="${BOT[s]}" y2="790" stroke="var(--${s})" stroke-width="${3.6 - i * 0.7}"/>`;
  });
  STRINGS.forEach(s => {
    for (let n = 0; n <= (s === "A" ? 19 : 6); n++) {
      const yy = y(n), xx = x(s, yy), m = OPEN[s] + n, r = n > 12 ? 11.5 : n > 6 ? 14.5 : 21;   // üst bölgede perdeler sıklaşır
      const cls = ["spot", n === 1 || n >= 6 ? "extra" : "", n > 12 ? "small" : n > 6 ? "mid" : ""].join(" ");
      h += `<g class="${cls}" id="p${m}" data-midi="${m}" style="--c:var(--${s})">
        <circle class="ring" cx="${xx}" cy="${yy}" r="${r}"/>
        <text x="${xx}" y="${yy + (n > 12 ? 3.5 : 5)}">${NAMES[m % 12]}</text>`;
      if (n <= 6) {
        const bx = xx + r * 0.82, by = yy + r * 0.82;
        h += `<circle class="badge" cx="${bx}" cy="${by}" r="8.5"/><text class="badge-t" x="${bx}" y="${by + 4}">${FINGER[n]}</text>`;
      }
      h += "</g>";
    }
    if (s === "A") return;
    for (let n = 7; n <= 19; n++) {      // aynı sesin bu teldeki eşi (isteğe bağlı gösterilir)
      const yy = y(n), xx = x(s, yy), m = OPEN[s] + n, r = n > 12 ? 11.5 : n > 6 ? 14.5 : 21;   // üst bölgede perdeler sıklaşır
      h += `<g class="spot alt${n > 12 ? " small" : " mid"}" data-midi="${m}" style="--c:var(--${s})">
        <circle class="ring" cx="${xx}" cy="${yy}" r="${r}"/><text x="${xx}" y="${yy + (n > 12 ? 3.5 : 5)}">${NAMES[m % 12]}</text></g>`;
    }
  });
  $("board").innerHTML = h;
}

/* ---------- Ses ---------- */
const SAMPLES = { C2: 36, D2: 38, G2: 43, A2: 45, C3: 48, D3: 50, G3: 55, A3: 57, C4: 60, D4: 62, E4: 64, G4: 67, A4: 69, C5: 72 };
let ctx = null, master = null, samples = null, ready = [], live = [];
let micMuteUntil = 0;   // uygulama ses çıkarırken mikrofonu dinleme (yankı)

async function audio() {   // gerçek çello kayıtları (tonejs-instruments, CC-BY 3.0)
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  }
  await ctx.resume();
  samples = samples || Promise.all(Object.entries(SAMPLES).map(async ([file, midi]) => {
    const res = await fetch(`samples/${file}.mp3`);
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    const first = buf.getChannelData(0).findIndex(v => Math.abs(v) > 0.01);
    return { midi, buf, offset: Math.max(0, first) / buf.sampleRate };
  }));
  ready = await samples;
}

function track(node, end) {
  live.push(node);
  node.onended = () => { live = live.filter(n => n !== node); };
  node.stop(end);
}

function voice(midi, at, seconds) {
  if (!ready.length) return;
  const near = ready.reduce((a, b) => Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a);
  const g = ctx.createGain(), src = ctx.createBufferSource();
  src.buffer = near.buf;
  src.playbackRate.value = 2 ** ((midi - near.midi) / 12);
  const len = Math.max(0.08, seconds);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(1, at + 0.02);
  g.gain.setValueAtTime(1, at + len - 0.06);
  g.gain.linearRampToValueAtTime(0, at + len);
  src.connect(g).connect(master);
  src.start(at, near.offset);
  track(src, at + len + 0.02);
  micMuteUntil = Math.max(micMuteUntil, performance.now() + (at - ctx.currentTime + len) * 1000 + 300);
}

function click(at, down) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = down ? 1760 : 1180;
  g.gain.setValueAtTime(down ? 0.35 : 0.22, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  o.connect(g).connect(master);
  o.start(at);
  track(o, at + 0.06);
}

function silence() {
  live.forEach(n => { try { n.stop(); } catch { /* zaten durdu */ } });
  live = [];
}

/* ---------- Çalma (ses saatine bağlı zamanlayıcı) ---------- */
let seg = null, prevSeg = null, timer = null, nIdx = 0, bIdx = 0;

function range() {
  if (!S.sel) return [0, S.total];
  return [S.sections[S.sel[0]].start, S.sections[S.sel[1]].end];
}
const firstNote = t => { const i = S.notes.findIndex(n => n.start + n.duration > t + 1e-6); return i < 0 ? S.notes.length : i; };
const firstBeat = t => { const i = S.beats.findIndex(b => b.t >= t - 1e-6); return i < 0 ? S.beats.length : i; };

function startPlay(withCount) {
  const [lo, hi] = range();
  if (S.pos < lo || S.pos >= hi - 0.05) S.pos = lo;
  let a0 = ctx.currentTime + 0.08;
  if (withCount) {
    const spb = 60 / S.bpm / S.rate, n = Math.max(2, Math.round(S.bar));
    for (let k = 0; k < n; k++) click(a0 + k * spb, k === 0);
    a0 += n * spb;
  }
  seg = { a0, s0: S.pos, endAt: null }; prevSeg = null;
  nIdx = firstNote(S.pos); bIdx = firstBeat(S.pos);
  S.playing = true;
  setPlayIcon();
  schedule();
  timer = setInterval(schedule, 25);
  requestAnimationFrame(frame);
}

function schedule() {
  if (!S.playing || seg.endAt !== null) return;
  const [lo, hi] = range();
  const horizon = ctx.currentTime + 0.2;
  for (let guard = 0; guard < 50; guard++) {
    const sH = Math.min(seg.s0 + (horizon - seg.a0) * S.rate, hi);
    while (nIdx < S.notes.length && S.notes[nIdx].start < sH) {
      const n = S.notes[nIdx++];
      const from = Math.max(n.start, seg.s0), to = Math.min(n.start + n.duration, hi);
      if (to - from > 0.06) voice(n.midi, seg.a0 + (from - seg.s0) / S.rate, (to - from) / S.rate);
    }
    while (bIdx < S.beats.length && S.beats[bIdx].t < sH) {
      const b = S.beats[bIdx++];
      if (S.metro) click(seg.a0 + (b.t - seg.s0) / S.rate, b.down);
    }
    if (sH < hi) break;
    const aEnd = seg.a0 + (hi - seg.s0) / S.rate;   // aralığın sonuna geldik
    if (!S.loop || hi - lo < 0.2) { seg.endAt = aEnd; break; }
    prevSeg = seg;
    seg = { a0: aEnd, s0: lo, endAt: null };
    nIdx = firstNote(lo); bIdx = firstBeat(lo);
  }
}

function frame() {
  if (!S.playing) return;
  const a = ctx.currentTime;
  if (seg.endAt !== null && a >= seg.endAt) {
    pause();
    S.pos = range()[0];
    render(true);
    document.dispatchEvent(new Event("cello:ended"));
    return;
  }
  if (prevSeg && a >= seg.a0) prevSeg = null;
  const g = prevSeg || seg;
  const counting = !prevSeg && a < seg.a0;
  const spb = 60 / S.bpm / S.rate;
  $("count").textContent = counting ? Math.ceil((seg.a0 - a) / spb) : "";
  $("count").classList.toggle("show", counting);
  if (!counting) S.pos = Math.min(S.total, g.s0 + (a - g.a0) * S.rate);
  render(true);
  requestAnimationFrame(frame);
}

function stopAudio() { clearInterval(timer); timer = null; silence(); seg = prevSeg = null; }
function pause() {
  S.playing = false;
  stopAudio();
  $("count").classList.remove("show");
  setPlayIcon();
}
async function togglePlay() {
  if (!S.notes.length) return;
  if (S.playing) { pause(); render(); return; }
  document.dispatchEvent(new Event("cello:play"));
  $("play").disabled = true;
  try { await audio(); } finally { $("play").disabled = false; }
  if (!S.playing) startPlay(S.countIn);
}
function restartIfPlaying() { if (S.playing) { stopAudio(); startPlay(false); } }
function jump(t) {
  S.pos = Math.max(0, Math.min(t, S.total));
  restartIfPlaying();
  render();
  document.dispatchEvent(new Event("cello:jump"));
}

async function step(dir) {
  const n = dir > 0
    ? S.notes.find(m => m.start > S.pos + 1e-3)
    : [...S.notes].reverse().find(m => m.start < S.pos - 0.05);
  if (!n) return;
  jump(n.start);
  if (!S.playing) { await audio(); voice(n.midi, ctx.currentTime + 0.01, Math.min(n.duration / S.rate, 1.2)); }
}

/* ---------- Ekran ---------- */
function setPlayIcon() {
  $("playIcon").innerHTML = S.playing ? '<path d="M7 4h4v16H7zM14 4h4v16h-4z"/>' : '<path d="M7 4v16l13-8z"/>';
  $("play").setAttribute("aria-label", S.playing ? "Duraklat" : "Çal");
}

function how(n) {
  if (!n.playable) return "Bu el konumunda çalınamıyor.";
  const tel = `${TR[n.string]} teli`;
  if (n.kind === "ust") return `${tel}, elini sapın aşağısına kaydır.`;
  if (n.finger === 0) return `${tel}, boş tel: hiçbir yere basma.`;
  return `${tel}, ${n.finger}. parmak${n.kind === "esnetme" ? " (parmağı uzatarak)" : ""}.`;
}

let lastNow = null, lastNext = null, lastSec = -1;
function render(follow = false) {
  const pos = S.pos;
  const cur = S.notes.find(n => pos >= n.start - 1e-6 && pos < n.start + n.duration) || null;
  const nxt = S.notes.find(n => n.start > pos + 1e-6 && n !== cur) || null;

  if (cur !== lastNow || nxt !== lastNext) {
    document.querySelectorAll(".spot.now, .spot.next").forEach(e => e.classList.remove("now", "next"));
    document.querySelectorAll(".blk.active, .alt.echo").forEach(e => e.classList.remove("active", "echo"));
    if (cur) document.querySelectorAll(`.alt[data-midi="${cur.midi}"]`).forEach(e => e.classList.add("echo"));
    if (nxt && nxt.playable && (!cur || cur.midi !== nxt.midi)) $("p" + nxt.midi)?.classList.add("next");
    if (cur) {
      if (cur.playable) $("p" + cur.midi)?.classList.add("now");
      $("b" + cur.id)?.classList.add("active");
    }
    const shown = cur || nxt;
    $("noteName").textContent = shown ? pretty(shown.name) : "–";
    $("noteHow").textContent = shown ? how(shown) : "Bitti. Baştan çalmak için Çal'a bas.";
    $("nextNote").textContent = cur && nxt ? `${pretty(nxt.name)} (${nxt.string ? TR[nxt.string] + " teli" : "çalınamaz"})` : "–";
    $("nowCard").style.setProperty("--nc", shown && shown.string ? `var(--${shown.string})` : "var(--line)");
    lastNow = cur; lastNext = nxt;
  }

  const sec = S.sections.findIndex(s => pos >= s.start - 1e-6 && pos < (S.sections[S.sections.indexOf(s) + 1]?.start ?? Infinity));
  if (sec !== lastSec) {
    document.querySelectorAll(".sec.active").forEach(e => e.classList.remove("active"));
    if (sec >= 0) $("s" + sec)?.classList.add("active");
    lastSec = sec;
  }

  document.querySelectorAll(".blk").forEach(e => e.classList.toggle("played", +e.dataset.end <= pos));
  $("playhead").style.left = pos * PX + "px";
  const sc = $("scroller"), px = pos * PX;
  if (follow) sc.scrollLeft = px - sc.clientWidth * 0.3;
  else if (px < sc.scrollLeft || px > sc.scrollLeft + sc.clientWidth - 40) sc.scrollLeft = px - 40;
}

function buildTimeline() {
  const width = S.total * PX + 80;
  let h = "";
  S.sections.forEach((s, i) => {
    const end = S.sections[i + 1]?.start ?? S.total;
    h += `<button class="sec" id="s${i}" data-i="${i}" style="left:${s.start * PX}px;width:${(end - s.start) * PX}px" aria-label="${i + 1}. kısım">${roman(i + 1)}</button>`;
  });
  h += `<div id="selBand" class="sel-band" hidden></div>`;
  S.notes.forEach((n, i) => {
    const lane = n.string || (n.midi >= 57 ? "A" : n.midi >= 50 ? "D" : n.midi >= 43 ? "G" : "C");
    const top = 30 + LANES.indexOf(lane) * 44 + 4;
    h += `<button class="blk${n.playable ? "" : " bad"}" id="b${n.id}" data-i="${i}" data-end="${n.start + n.duration}" tabindex="-1"
      style="left:${n.start * PX}px;width:${Math.max(n.duration * PX - 3, 30)}px;top:${top}px;--c:var(--${lane})"
      title="${pretty(n.name)}: ${how(n)}">${pretty(n.name)}</button>`;
  });
  h += `<div id="playhead" class="playhead"></div>`;
  $("track").style.width = width + "px";
  $("track").innerHTML = h;
  lastNow = lastNext = undefined; lastSec = -2;
}

function showSelection() {
  document.querySelectorAll(".sec.selected").forEach(e => e.classList.remove("selected"));
  const band = $("selBand");
  if (!S.sel) {
    band.hidden = true;
    $("selInfo").textContent = "Bir kısmın Roma rakamına dokun, sadece onu çalış. Aralık için ikinci bir kısma dokun.";
    return;
  }
  const [a, b] = S.sel;
  for (let i = a; i <= b; i++) $("s" + i).classList.add("selected");
  const [lo, hi] = range();
  band.hidden = false;
  band.style.left = lo * PX + "px";
  band.style.width = (hi - lo) * PX + "px";
  $("selInfo").textContent = (a === b ? `${roman(a + 1)}. kısım seçili.` : `${roman(a + 1)}–${roman(b + 1)}. kısımlar seçili.`)
    + " Seçimi kaldırmak için aynı kısma tekrar dokun.";
}

function selectSection(i) {
  if (S.sel && S.sel[0] === S.sel[1] && S.sel[0] === i) S.sel = null;
  else if (S.sel && S.sel[0] === S.sel[1]) S.sel = [Math.min(S.sel[0], i), Math.max(S.sel[0], i)];
  else S.sel = [i, i];
  showSelection();
  S.pos = range()[0];
  restartIfPlaying();
  render();
  document.dispatchEvent(new Event("cello:jump"));
}

function showTempo() {
  const bpm = Math.round(S.bpm * S.rate);
  $("tempoInfo").textContent = `${S.notes.length} nota, ${S.sections.length} kısım. Tempo: dakikada ${bpm} vuruş.`;
  $("rate").textContent = `%${Math.round(S.rate * 100)}`;
  $("speed").value = S.rate;
  document.querySelectorAll(".presets button").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.rate === S.rate)));
}

/* ---------- Parça yükleme ---------- */
let shiftBy = 0, suggested = 0, bpmOverride = null;

function useSong(data) {
  pause();
  Object.assign(S, {
    notes: data.notes, beats: data.beats, sections: data.sections, bpm: data.bpm,
    bar: data.beatsPerMeasure, sel: null, pos: 0,
    total: Math.max(...data.notes.map(n => n.start + n.duration)),
  });
  $("songTitle").textContent = data.title || "Parça";
  S.key = `${data.title}:${data.notes.length}`;
  suggested = data.suggestedShift;
  $("info").textContent = (data.transcribed
    ? `Ses kaydından ${data.notes.length} nota çıkardım, tempo yaklaşık ${Math.round(data.bpm)}. Kusursuz olmayabilir; tek başına çalınmış çello kayıtlarında en iyi sonucu verir. `
    : "") + (data.unplayable ? `${data.unplayable} nota bu sapta çalınamıyor (çizgili kutular).` : "");
  $("bpmFix").hidden = !data.transcribed;
  if (data.transcribed) $("bpmIn").value = Math.round(data.bpm);
  $("shift").hidden = !(data.unplayable && suggested);
  buildTimeline();
  showSelection();
  showTempo();
  fitBoard();
  render();
  document.dispatchEvent(new Event("cello:song"));
}

/* Parçayı tarayıcıdaki motordan al (sunucu yok). producer: parça verisini döndüren (async) işlev. */
async function fetchSong(producer) {
  try {
    useSong(await producer());
    return true;
  } catch (e) {
    $("info").textContent = e && e.message ? e.message : "Parça yüklenemedi.";
    return false;
  }
}

const AUDIO_EXT = /\.(wav|mp3|flac|ogg|m4a|aac)$/i;
async function songFromFile(file) {
  const audioFile = AUDIO_EXT.test(file.name), limit = audioFile ? 20e6 : 5e6;
  if (file.size > limit) throw new Error(`Dosya ${limit / 1e6} MB'tan büyük.`);
  const title = file.name.replace(/\.[^.]+$/, "") || "Dosyan";
  let raw, tempos, bar;
  if (audioFile) {                     // yalnız ses kaydında yapay zekâ nota çıkarır
    const r = await CelloTranscribe.transcribe(await file.arrayBuffer(), bpmOverride);
    raw = r.raw; tempos = [[0, r.bpm]]; bar = 4;
    if (!raw.length) throw new Error("Kayıtta nota bulunamadı. Tek başına çalınmış, net bir çello kaydı deneyin.");
  } else {                             // MIDI/MusicXML doğrudan okunur, tahmin yok
    try { ({ raw, tempos, bar } = await CelloScores.parseScore(file)); }
    catch (e) { throw new Error(e.message && !/^[A-Z][a-z]+Error/.test(e.message) ? e.message : "Dosya okunamadı. Bozuk olabilir."); }
    if (!raw.length) throw new Error("Dosyada nota bulunamadı.");
  }
  const data = CelloCore.build(raw, tempos, bar, shiftBy, title);
  data.transcribed = audioFile;
  return data;
}

function markSong(id) {
  document.querySelectorAll("#songs button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
}

async function loadLibrary() {
  try {
    const list = CelloCore.songList();
    $("songs").innerHTML = list.map((s, i) => `<button class="stop" data-id="${s.id}" data-order="${i}" aria-pressed="false">
        <span class="medallion">${roman(i + 1)}</span><span class="stop-title">${s.title}</span><span class="stars" aria-hidden="true"></span>
      </button>`).join("");
    document.dispatchEvent(new CustomEvent("cello:library", { detail: list }));
    const first = list.some(s => s.id === store.get("song")) ? store.get("song") : list[0].id;
    if (await fetchSong(() => CelloCore.songData(first))) markSong(first);
  } catch (e) {
    $("info").textContent = "Parçalar yüklenemedi: " + (e && e.message);
  }
}

function sendFile() {
  const file = $("file").files[0];
  $("info").textContent = AUDIO_EXT.test(file.name) ? "Kayıt dinleniyor, notalar çıkarılıyor… (ilk seferde yapay zekâ modeli de yüklenir)" : "";
  fetchSong(() => songFromFile(file)).then(ok => ok && markSong(null));
}

/* ---------- Olaylar ---------- */
function setToggle(id, key) {
  const btn = $(id);
  btn.setAttribute("aria-pressed", String(S[key]));
  btn.onclick = () => {
    S[key] = !S[key];
    store.set(key, S[key]);
    btn.setAttribute("aria-pressed", String(S[key]));
    if (key === "loop" || key === "metro") restartIfPlaying();
    if (key === "allSpots") showAll();
  };
}

function setRate(r) {
  S.rate = Math.round(r * 100) / 100;
  store.set("rate", S.rate);
  showTempo();
  restartIfPlaying();
}

$("songs").onclick = e => {
  const b = e.target.closest("button");
  if (!b || b.classList.contains("locked")) return;
  store.set("song", b.dataset.id);
  fetchSong(() => CelloCore.songData(b.dataset.id)).then(ok => ok && markSong(b.dataset.id));
};
$("file").onchange = () => { shiftBy = 0; bpmOverride = null; if ($("file").files[0]) sendFile(); };
$("bpmGo").onclick = () => { bpmOverride = Math.max(30, Math.min(200, +$("bpmIn").value || 60)); if ($("file").files[0]) sendFile(); };
$("shift").onclick = () => { shiftBy += suggested; sendFile(); };
$("play").onclick = togglePlay;
$("restart").onclick = () => jump(range()[0]);
$("prev").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("speed").oninput = e => setRate(+e.target.value);
document.querySelector(".presets").onclick = e => { const b = e.target.closest("button"); if (b) setRate(+b.dataset.rate); };
$("track").onclick = e => {
  const sec = e.target.closest(".sec"), blk = e.target.closest(".blk");
  if (sec) selectSection(+sec.dataset.i);
  else if (blk) jump(S.notes[+blk.dataset.i].start);
};
$("board").onclick = async e => {
  const spot = e.target.closest(".spot");
  if (!spot || S.playing) return;
  await audio();
  voice(+spot.dataset.midi, ctx.currentTime + 0.01, 1.4);
};
document.addEventListener("keydown", e => {
  if (e.target.closest("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "Space") {
    if (e.target.tagName === "BUTTON") return;      // düğmenin kendi boşluk tuşu
    e.preventDefault(); togglePlay();
  } else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
  else if (e.key.toLowerCase() === "t") $("loop").click();
});

setToggle("loop", "loop");
setToggle("metro", "metro");
setToggle("countIn", "countIn");
S.allSpots = store.get("allSpots", false);
setToggle("allSpots", "allSpots");
function fitBoard() {           // parça alt bölgeyi kullanmıyorsa sap yakınlaşır
  const upper = S.allSpots || S.notes.some(n => n.kind === "ust");
  $("board").setAttribute("viewBox", upper ? "0 -160 400 960" : "0 -160 400 590");
}
function showAll() {
  fitBoard();
  document.body.classList.toggle("all", S.allSpots);
  const label = document.getElementById("upperLabel");
  if (label) label.textContent = S.allSpots ? "Üst bölge" : "Üst bölge, yalnız La teli";
}
drawBoard();
showAll();
document.addEventListener("DOMContentLoaded", loadLibrary);   // oyun modülü (kilitler, yıldızlar) yüklendikten sonra
