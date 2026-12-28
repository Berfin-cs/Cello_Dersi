"use strict";
/* Sunucusuz çekirdek: Python arka ucunun (score/, practice/, main.build) birebir JavaScript karşılığı.
   Parmak yeri, kısımlar, tempo haritası, hazır parçalar, geri bildirim ve canlı değerlendirici. */
(function (root) {
  /* Python'un round() fonksiyonu gibi: tam yarımlarda çift sayıya yuvarlar. */
  function pyRound(x, digits = 0) {
    const f = 10 ** digits, v = x * f, r = Math.round(v);
    const out = Math.abs(v % 1) === 0.5 ? (r % 2 === 0 ? r : r - 1) : r;
    return out / f;
  }

  /* ---------- Parmak yeri (score/fingering.py) ---------- */
  const OPEN = { C: 36, G: 43, D: 50, A: 57 };
  const FINGER = { 0: 0, 2: 1, 3: 2, 4: 3, 5: 4 };
  const TABLE = new Map(), KIND = new Map();
  for (const [s, base] of Object.entries(OPEN)) {
    for (const [step, f] of Object.entries(FINGER)) { TABLE.set(base + +step, [s, f]); KIND.set(base + +step, "ana"); }
  }
  for (const [s, base] of Object.entries(OPEN)) {            // esnetme: 1. parmak geri, 4. parmak ileri
    for (const [step, finger] of [[1, 1], [6, 4]]) { TABLE.set(base + step, [s, finger]); KIND.set(base + step, "esnetme"); }
  }
  for (let step = 7; step < 20; step++) { TABLE.set(OPEN.A + step, ["A", 1]); KIND.set(OPEN.A + step, "ust"); }
  const NOTE_NAMES = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
  const noteName = m => NOTE_NAMES[((m % 12) + 12) % 12];

  function bestShift(midis) {
    let best = null, key = null;
    for (let s = -24; s <= 24; s++) {
      const k = [midis.filter(m => !TABLE.has(m + s)).length, Math.abs(s), -s];
      if (!key || k[0] < key[0] || (k[0] === key[0] && (k[1] < key[1] || (k[1] === key[1] && k[2] < key[2])))) { best = s; key = k; }
    }
    return best;
  }

  function annotate(raw, shift = 0) {
    return raw.map(([midi, start, dur], i) => {
      const m = midi + shift, [string, finger] = TABLE.get(m) || [null, null];
      return { id: `n${i}`, midi: m, name: noteName(m), startBeat: start, durationBeats: dur,
               string, finger, kind: KIND.get(m) ?? null, playable: TABLE.has(m) };
    });
  }

  /* ---------- Kısımlar (score/sectioner.py) ---------- */
  function split(notes, beatsPerMeasure = 4) {
    if (!notes.length) return [];
    const bar = beatsPerMeasure || 4;
    const measures = Math.floor(notes[notes.length - 1].startBeat / bar) + 1;
    const size = bar * (notes.length / measures <= 6 ? 2 : 1);
    const groups = new Map();
    for (const n of notes) {
      n.measure = Math.floor(n.startBeat / bar + 1e-9) + 1;
      const k = Math.floor(n.startBeat / size + 1e-9);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(n);
    }
    return [...groups.keys()].sort((a, b) => a - b).map((k, i) => {
      const g = groups.get(k), last = g[g.length - 1];
      return { id: `s${i}`, label: String(i + 1), kind: "auto", noteIds: g.map(n => n.id),
               startBeat: g[0].startBeat, start: g[0].start, end: last.start + last.duration };
    });
  }

  /* ---------- Hazır parçalar (score/songs.py) ---------- */
  const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SONGS = {
    "bos-teller": ["Boş teller", 70, 4, "C2:2 C2:2 | G2:2 G2:2 | D3:2 D3:2 | A3:2 A3:2 | A3:2 D3:2 | G2:2 C2:2"],
    "kanon": ["Pachelbel Kanonu (çello partisi)", 60, 4,
      "D3:2 A2:2 | B2:2 F#2:2 | G2:2 D2:2 | G2:2 A2:2 | D3:2 A2:2 | B2:2 F#2:2 | G2:2 D2:2 | G2:2 A2:2"],
    "frere": ["Frère Jacques", 100, 4,
      "D3 E3 F#3 D3 | D3 E3 F#3 D3 | F#3 G3 A3:2 | F#3 G3 A3:2 | " +
      "A3:0.5 B3:0.5 A3:0.5 G3:0.5 F#3 D3 | A3:0.5 B3:0.5 A3:0.5 G3:0.5 F#3 D3 | D3 A2 D3:2 | D3 A2 D3:2"],
    "nese": ["Neşeye Övgü (Beethoven)", 100, 4,
      "F#3 F#3 G3 A3 | A3 G3 F#3 E3 | D3 D3 E3 F#3 | F#3:1.5 E3:0.5 E3:2 | " +
      "F#3 F#3 G3 A3 | A3 G3 F#3 E3 | D3 D3 E3 F#3 | E3:1.5 D3:0.5 D3:2"],
  };
  function tokenMidi(tok) {
    const acc = tok.slice(1, -1);
    return 12 * (+tok[tok.length - 1] + 1) + STEPS[tok[0]] + (acc.split("#").length - 1) - (acc.split("b").length - 1);
  }
  function songBars(text) {
    return text.split("|").map(bar => bar.trim().split(/\s+/).filter(Boolean).map(t => {
      const [nm, dur] = t.split(":"); return [nm, dur ? +dur : 1];
    }));
  }
  function songNotes(id) {
    let beat = 0; const raw = [];
    for (const bar of songBars(SONGS[id][3])) for (const [nm, dur] of bar) { if (nm !== "R") raw.push([tokenMidi(nm), beat, dur]); beat += dur; }
    return raw;
  }

  /* ---------- Parçayı oluştur (main.build) ---------- */
  function build(raw, tempos, bar = 4, shift = 0, title = "") {
    tempos = [...tempos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (!tempos.length || tempos[0][0] > 0) tempos.unshift([0, 120]);
    const seconds = beat => {
      let total = 0;
      for (let i = 0; i < tempos.length; i++) {
        const [start, bpm] = tempos[i];
        if (beat <= start) break;
        const end = i + 1 < tempos.length ? tempos[i + 1][0] : beat;
        total += (Math.min(beat, end) - start) * 60 / bpm;
      }
      return total;
    };
    const notes = annotate(raw, shift);
    for (const n of notes) {
      n.start = seconds(n.startBeat);
      n.duration = seconds(n.startBeat + n.durationBeats) - n.start;
    }
    const last = Math.max(...notes.map(n => n.startBeat + n.durationBeats));
    const beats = [];
    for (let k = 0; k <= Math.ceil(last - 1e-9); k++) beats.push({ t: seconds(k), down: Math.abs(k / bar - pyRound(k / bar)) < 1e-6 });
    return { title, bpm: tempos[0][1], beatsPerMeasure: bar, notes, beats, sections: split(notes, bar),
             unplayable: notes.filter(n => !n.playable).length, suggestedShift: bestShift(notes.map(n => n.midi)) };
  }
  const songList = () => Object.entries(SONGS).map(([id, v]) => ({ id, title: v[0] }));
  function songData(id) {
    if (!SONGS[id]) throw new Error("Böyle bir parça yok.");
    const [title, bpm, bar] = SONGS[id];
    return build(songNotes(id), [[0, bpm]], bar, 0, title);
  }

  /* Aynı anda başlayanlardan en tizini tut, üst üste binenleri kısalt (score/parser._monophonic). */
  function monophonic(events) {
    const top = new Map();
    for (const [midi, start, dur] of events) {
      if (dur > 0 && (!top.has(start) || midi > top.get(start)[0])) top.set(start, [midi, start, dur]);
    }
    const notes = [...top.keys()].sort((a, b) => a - b).map(k => top.get(k));
    for (let i = 0; i < notes.length - 1; i++) {
      const [m, s, d] = notes[i];
      notes[i] = [m, s, Math.min(d, notes[i + 1][1] - s)];
    }
    return notes;
  }

  /* ---------- Geri bildirim (practice/feedback.py) ---------- */
  const TR = { C: "Do", G: "Sol", D: "Re", A: "La" };
  const STRING_MM = 690;
  const etHz = (midi, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
  const openHz = (s, a4 = 440) => etHz(57, a4) / 1.5 ** "ADGC".indexOf(s);
  const targetHz = note => (note.finger === 0 && note.string ? openHz(note.string) : etHz(note.midi));
  const cents = (hz, ref) => 1200 * Math.log2(hz / ref);
  const nearestMidi = hz => pyRound(69 + 12 * Math.log2(hz / 440));
  const fingerMm = (note, c) => Math.abs(STRING_MM * 2 ** (-(note.midi - OPEN[note.string]) / 12) * (1 - 2 ** (-c / 1200)));
  const fb = (code, message, mood, c = null, played = null) => ({
    code, message, mascotState: mood, cents: c === null ? null : pyRound(c, 1),
    playedMidi: played, playedName: played === null ? null : noteName(played) });
  function where(midi) {
    const t = TABLE.get(midi);
    if (!t) return [null, ""];
    return [t[0], t[1] === 0 ? "boş tel" : `${t[1]}. parmak`];
  }

  function judge(note, hz, tolerance = 30) {
    const c = cents(hz, targetHz(note)), nm = note.name, played = nearestMidi(hz);
    if (Math.abs(c) <= tolerance) return fb("OK", `Harika, ${nm} tam yerinde.`, "celebrate", c, played);
    const diff = played - note.midi;
    if (diff === 0 || Math.abs(c) < 50) {
      const side = c < 0 ? "pest (kalın)" : "tiz (ince)";
      if (note.finger === 0) {
        const act = c < 0 ? "biraz sıkıştır" : "biraz gevşet";
        return fb("TUNE_OPEN_STRING", `${TR[note.string]} teli akortsuz: yaklaşık ${Math.abs(pyRound(c))} sent ${side}. İnce akort vidasını ${act}.`, "guide", c, played);
      }
      const way = c < 0 ? "aşağı, köprüye doğru" : "yukarı, kafaya doğru";
      if (note.kind === "ust" || !note.string) {
        return fb(c < 0 ? "FLAT" : "SHARP", `${nm} biraz ${side} kaldı: elini çok az ${way} kaydır.`, "guide", c, played);
      }
      const mm = Math.max(1, pyRound(fingerMm(note, c)));
      return fb(c < 0 ? "FLAT" : "SHARP", `${nm} biraz ${side} kaldı: parmağını yaklaşık ${mm} mm ${way} kaydır.`, "guide", c, played);
    }
    if (((diff % 12) + 12) % 12 === 0) {
      return fb("WRONG_OCTAVE", `Nota adı doğru ama ses bir oktav ${diff < 0 ? "kalın" : "ince"} geliyor. Doğru telde misin?`, "guide", c, played);
    }
    let msg = `${nm} yerine ${noteName(played)} geldi.`;
    const [pString, pHow] = where(played);
    if (note.string && pString) {
      const tHow = note.finger === 0 ? "boş tel" : `${note.finger}. parmak`;
      msg += pString === note.string
        ? ` ${TR[pString]} telinde ${tHow} yerine ${pHow} çalmış olabilirsin.`
        : ` ${TR[note.string]} teli yerine ${TR[pString]} telini çalıyor olabilirsin.`;
    }
    return fb("WRONG_NOTE", msg, "guide", c, played);
  }

  function tuner(hz) {
    const string = [..."CGDA"].reduce((a, b) => (Math.abs(cents(hz, openHz(b))) < Math.abs(cents(hz, openHz(a))) ? b : a));
    const c = cents(hz, openHz(string));
    if (Math.abs(c) > 150) return { code: "FAR", string: null, cents: null, message: "Bir boş teli çal: hiçbir yere basmadan yayı çek." };
    const tel = `${TR[string]} teli`;
    const msg = Math.abs(c) <= 5 ? `${tel} akortlu.`
      : `${tel} ${Math.abs(pyRound(c))} sent ${c < 0 ? "pest" : "tiz"}: ince akort vidasını ${c < 0 ? "sıkıştır" : "gevşet"}.`;
    return { code: "TUNER", string, cents: pyRound(c, 1), message: msg };
  }

  /* ---------- Canlı değerlendirici (practice/evaluator.py) ---------- */
  const FRAME = 0.016, WINDOW = 6, QUIET_DB = -50;
  function medianLow(values) {
    const s = [...values].sort((a, b) => a - b);
    return s[Math.floor((s.length - 1) / 2)];
  }

  class Evaluator {
    constructor(tolerance = 30, hold = 0.3) {
      this.tolerance = tolerance; this.hold = hold;
      this.target = null; this.seq = 0;
      this.recent = []; this.peakDb = -90;
      this.okTime = 0; this.done = false; this.needGap = false;
      this.prev = null; this.prevQuiet = 0; this.prevChange = 0;
    }
    setTarget(note, seq = 0) {
      const same = note !== null && this.target !== null && note.midi === this.target.midi;
      this.prev = this.target !== null && note !== null && !same ? this.target.midi : null;
      this.target = note; this.seq = seq;
      this.okTime = 0; this.done = false;
      this.needGap = same;
      this.recent = []; this.prevQuiet = 0; this.prevChange = 0;
    }
    pitch() {
      const voiced = this.recent.filter(([h]) => h).map(([h]) => h);
      return voiced.length < 4 ? null : medianLow(voiced);
    }
    feed(frames) {
      if (!frames.length) return null;
      let passed = false, level = -90;
      for (const [, hz, conf, db] of frames) {
        level = Math.max(level, db);
        this.peakDb = Math.max(db, this.peakDb - 0.5);
        const voiced = conf >= 0.5 && db > -70;
        if (this.needGap) {
          if (!voiced || db < this.peakDb - 8) this.needGap = false;
          continue;
        }
        this.recent.push([voiced ? hz : null, db]);
        if (this.recent.length > WINDOW) this.recent.splice(0, this.recent.length - WINDOW);
        if (this.target === null || this.done) continue;
        const p = this.pitch();
        if (this.prev !== null) {
          if (!voiced) this.prevQuiet += 1;
          else if (p !== null && nearestMidi(p) !== this.prev) this.prevChange += 1;
          else { this.prevQuiet = 0; this.prevChange = 0; }
          if (this.prevQuiet < 3 && this.prevChange < 2) continue;
          this.prev = null;
        }
        if (voiced && p && judge(this.target, p, this.tolerance).code === "OK") {
          this.okTime += FRAME;
          if (this.okTime >= this.hold) { this.done = true; passed = true; }
        } else this.okTime = 0;
      }
      const out = { type: "pitch", seq: this.seq, level: pyRound(level, 1), passed,
                    waitingGap: this.needGap, holdingPrev: this.prev !== null };
      const p = this.pitch();
      if (p === null || this.needGap || this.prev !== null) return Object.assign(out, { hz: null, feedback: null });
      Object.assign(out, { hz: pyRound(p, 2), midi: nearestMidi(p), name: noteName(nearestMidi(p)) });
      const quiet = Math.max(...this.recent.filter(([h]) => h).map(([, db]) => db)) < QUIET_DB;
      if (this.target === null) out.feedback = tuner(p);
      else if (quiet) out.feedback = { code: "TOO_QUIET", mascotState: "guide", cents: null,
                                       message: "Ses çok kısık: yayı biraz bastırarak çek ya da mikrofona yaklaş." };
      else out.feedback = judge(this.target, p, this.tolerance);
      return out;
    }
  }

  const api = { pyRound, OPEN, TABLE, KIND, noteName, bestShift, annotate, split, SONGS, songNotes, songList, songData,
                build, monophonic, etHz, openHz, targetHz, cents, nearestMidi, judge, tuner, Evaluator, medianLow };
  root.CelloCore = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
