"use strict";
/* Yalnızca ses kaydı (WAV/MP3...) yüklendiğinde: tek çello kaydını notalara çevirir.
   swift_f0.segment_notes ve audio/transcriber.py'nin karşılığı. */
(function (root) {
  const { pyRound } = root.CelloCore;
  const MAX_SECONDS = 300, MIN_NOTE = 0.08;

  /* Perde çizgisini notalara böler: dinamik programlama, notalar ile boşlukların en düşük toplam maliyeti. */
  function segmentNotes(result, holdMs = 80) {
    const { timestamps, pitch, confidence } = result, level = result.loudness, n = timestamps.length;
    const valid = pitch.map(p => Number.isFinite(p) && p > 0);
    if (!valid.some(Boolean)) return [];
    const m = new Float64Array(n), w = new Float64Array(n), q = new Float64Array(n);
    for (let t = 0; t < n; t++) {
      if (valid[t]) m[t] = 69 + 12 * Math.log2(pitch[t] / 440);
      w[t] = valid[t] ? confidence[t] : 0;
    }
    const pad = i => (i < 4 ? level[3 - i] : i >= n + 4 ? level[2 * n + 3 - i] : level[i - 4]);   // numpy "symmetric"
    for (let t = 0; t < n; t++) {
      let left = -Infinity, right = -Infinity;
      for (let j = 0; j < 5; j++) { left = Math.max(left, pad(t + j)); right = Math.max(right, pad(t + 4 + j)); }
      const cc = Math.min(0.99, Math.max(0.01, w[t]));
      q[t] = -Math.log(cc / (1 - cc)) + Math.max(0, Math.min(left, right) - level[t] - 10 * Math.log10(2));
    }
    const mu = [...new Set(m.filter((_, t) => valid[t]).map(v => Math.floor(v * 100 + 0.5) / 100))].sort((a, b) => a - b);
    const beta = holdMs / 1000 / 0.016, K = mu.length;
    const vn = new Float64Array(K).fill(Infinity), noteStart = new Int32Array(K);
    const back = new Int32Array(n + 1), kind = new Int32Array(n + 1).fill(-1);
    let best = 0;
    for (let t = 0; t < n; t++) {
      const start = best + beta, mt = m[t], wt = w[t], qt = q[t];
      let j = 0, jv = Infinity;
      for (let k = 0; k < K; k++) {
        if (start < vn[k]) { noteStart[k] = t; vn[k] = start; }
        vn[k] += Math.min(Math.abs(mu[k] - mt), 2) * wt + qt;
        if (vn[k] < jv) { jv = vn[k]; j = k; }
      }
      if (jv < best) { best = jv; back[t + 1] = noteStart[j]; kind[t + 1] = j; }
      else back[t + 1] = t;
    }
    const notes = [];
    for (let b = n; b > 0;) {
      const a = back[b];
      if (kind[b] >= 0) notes.push({ start: timestamps[a], end: timestamps[b - 1] + 0.016, pitchHz: 440 * 2 ** ((mu[kind[b]] - 69) / 12) });
      b = a;
    }
    return notes.reverse();
  }

  function median(values) {
    const s = [...values].sort((a, b) => a - b), k = s.length >> 1;
    return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
  }

  /* Başlangıçları sekizlik ızgaraya en iyi oturtan tempo (60-130). */
  function estimateBpm(onsets) {
    if (onsets.length < 4) return 60;
    const iois = onsets.slice(1).map((v, i) => v - onsets[i]).filter(v => v > 0.05);
    const typical = iois.length ? median(iois) : 1;
    let best = 60, bestScore = 1e9;
    for (let k = 0; k <= 141; k++) {
      const bpm = 60 + 0.5 * k;
      if (bpm > 130.25) break;
      const grid = 30 / bpm;
      let fit = 0;
      for (const o of onsets) { const rel = (o - onsets[0]) / grid; fit += Math.abs(rel - pyRound(rel)); }
      const score = fit / onsets.length + 0.04 * Math.abs(Math.log2(typical * bpm / 60));
      if (score < bestScore) { best = bpm; bestScore = score; }
    }
    return best;
  }

  /* Döner: { raw: [[midi, başlangıç_vuruşu, süre_vuruş]], bpm } */
  async function transcribe(arrayBuffer, bpm = null) {
    let buffer;
    try {
      buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(arrayBuffer);
    } catch {
      throw new Error("Ses dosyası okunamadı. WAV, MP3, FLAC veya OGG yükleyin.");
    }
    if (buffer.duration > MAX_SECONDS) throw new Error("Kayıt 5 dakikadan uzun. Daha kısa bir bölüm yükleyin.");
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
    }
    // Kanal ortalamasının tepesi Python'daki gibi (mono'ya çevirip tepeye göre ölçekle).
    const mono = await root.SwiftF0Web.to16k(buffer);
    let monoPeak = 0;
    for (let i = 0; i < mono.length; i++) { const a = Math.abs(mono[i]); if (a > monoPeak) monoPeak = a; }
    if (peak < 1e-4 || monoPeak < 1e-6) throw new Error("Kayıt sessiz görünüyor.");
    const scaled = new Float32Array(mono.length);
    for (let i = 0; i < mono.length; i++) scaled[i] = mono[i] / monoPeak * 0.5;   // SwiftF0 sesi kendisi yükseltmez

    const result = await root.SwiftF0Web.detect(scaled);
    const notes = segmentNotes(result).filter(nt => nt.end - nt.start >= MIN_NOTE);
    if (!notes.length) return { raw: [], bpm: bpm || 60 };
    bpm = bpm ? +bpm : estimateBpm(notes.map(nt => nt.start));
    const beat = 60 / bpm, t0 = notes[0].start, raw = [];
    for (const nt of notes) {
      let start = pyRound((nt.start - t0) / beat * 2) / 2;
      const dur = Math.max(0.5, pyRound((nt.end - nt.start) / beat * 2) / 2);
      if (raw.length && start <= raw[raw.length - 1][1]) start = raw[raw.length - 1][1] + 0.5;
      raw.push([pyRound(69 + 12 * Math.log2(nt.pitchHz / 440)), start, dur]);
    }
    for (let i = 0; i + 1 < raw.length; i++) raw[i][2] = Math.min(raw[i][2], raw[i + 1][1] - raw[i][1]);
    return { raw, bpm };
  }

  const api = { segmentNotes, estimateBpm, transcribe };
  root.CelloTranscribe = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
