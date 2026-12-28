"use strict";
/* SwiftF0 perde modeli, tarayıcıda (onnxruntime-web). Python paketi swift_f0 0.3.0'ın core.py'sinin karşılığı.
   Model 16 kHz ham ses alır; 256 örneklik (16 ms) her kare için perde ve güven verir. */
(function (root) {
  const SAMPLE_RATE = 16000, HOP = 256, FRAME_PERIOD = HOP / SAMPLE_RATE;
  const LOOKAHEAD_FRAMES = 10, LEFT_FRAMES = 11, WINDOW_FRAMES = 1875, SILENCE_PEAK = 1e-3;
  const FMIN = 55, FMAX = 1400;                       // çellonun en kalın Do'su 65,4 Hz

  let session = null, loading = null;
  const base = (() => {
    const s = typeof document !== "undefined" && document.currentScript ? document.currentScript.src : "";
    return s ? new URL("../../", s).href : "./";
  })();

  function load() {
    if (session) return Promise.resolve(session);
    if (!loading) {
      const ort = root.ort;
      ort.env.wasm.wasmPaths = base + "vendor/ort/";
      ort.env.wasm.numThreads = 1;                    // GitHub Pages çok iş parçacığına izin vermez; model zaten küçük
      loading = ort.InferenceSession.create(base + "model/swift-f0.onnx", { executionProviders: ["wasm"] })
        .then(s => (session = s))
        .catch(e => { loading = null; throw e; });
    }
    return loading;
  }

  /* Modeli bir kez çalıştırır; ayrıca sessiz kareleri sıfırlar ve ses seviyesini (dB) hesaplar. */
  async function run(audio, fmin, fmax) {
    const ort = root.ort, s = await load();
    const out = await s.run({
      audio: new ort.Tensor("float32", audio, [1, audio.length]),
      fmin: new ort.Tensor("float32", new Float32Array([fmin]), []),
      fmax: new ort.Tensor("float32", new Float32Array([fmax]), []),
    }, ["pitch", "confidence"]);
    const pitch = Float64Array.from(out.pitch.data), confidence = Float64Array.from(out.confidence.data);
    const n = confidence.length, power = new Float64Array(n), loudness = new Float64Array(n);
    for (let f = 0; f < n; f++) {
      let peak = 0, p = 0;
      const lim = audio.length >= HOP ? HOP : audio.length;
      for (let k = 0; k < lim; k++) {
        const v = audio[f * HOP + k];
        const a = Math.abs(v); if (a > peak) peak = a;
        p += v * v;
      }
      if (peak < SILENCE_PEAK) confidence[f] = 0;
      power[f] = p;
    }
    for (let f = 0; f < n; f++) {
      loudness[f] = 20 * Math.log10(Math.max(Math.sqrt(((f ? power[f - 1] : 0) + power[f]) / 512), 1e-7));
    }
    return { pitch, confidence, loudness };
  }

  /* Bütün kaydı kareler halinde inceler (detect). audio: 16 kHz Float32Array. */
  async function detect(signal, fmin = FMIN, fmax = FMAX) {
    const n = Math.max(1, Math.floor(signal.length / HOP));
    const pitch = [], confidence = [], loudness = [];
    for (let start = 0; start < n; start += WINDOW_FRAMES) {
      const end = Math.min(start + WINDOW_FRAMES, n), left = Math.max(0, start - LEFT_FRAMES);
      const win = end < n ? signal.subarray(left * HOP, (end + LOOKAHEAD_FRAMES) * HOP) : signal.subarray(left * HOP);
      const r = await run(win, fmin, fmax);
      for (let f = start - left; f < end - left; f++) { pitch.push(r.pitch[f]); confidence.push(r.confidence[f]); loudness.push(r.loudness[f]); }
    }
    return { timestamps: pitch.map((_, i) => i * FRAME_PERIOD), pitch, confidence, loudness };
  }

  /* Canlı akış: kare ancak 10 kare sonrası da geldiğinde kesinleşir (PitchStream). */
  class PitchStream {
    constructor(fmin = FMIN, fmax = FMAX) {
      this.fmin = fmin; this.fmax = fmax;
      this.buffer = new Float32Array(0); this.base = 0; this.emitted = 0;
    }
    async push(signal) {                               // signal: 16 kHz
      const joined = new Float32Array(this.buffer.length + signal.length);
      joined.set(this.buffer); joined.set(signal, this.buffer.length);
      this.buffer = joined;
      const first = this.emitted - this.base, available = Math.floor(this.buffer.length / HOP);
      let last = available - LOOKAHEAD_FRAMES;
      const frames = [];
      if (last > first) {
        const r = await run(this.buffer, this.fmin, this.fmax);
        for (let f = first; f < last; f++) frames.push([(this.emitted + f - first) * FRAME_PERIOD, r.pitch[f], r.confidence[f], r.loudness[f]]);
      }
      this.emitted += frames.length;
      const keep = Math.max(0, this.emitted - LEFT_FRAMES) - this.base;
      this.buffer = this.buffer.slice(keep * HOP);
      this.base += keep;
      return frames;
    }
  }

  /* Herhangi bir örnekleme hızından 16 kHz'e akış halinde, pencereli sinc ile (7,2 kHz alçak geçiren). */
  class Resampler {
    constructor(inRate, outRate = SAMPLE_RATE) {
      this.ratio = inRate / outRate; this.pass = inRate === outRate;
      this.half = Math.ceil(16 * Math.max(1, this.ratio));        // çekirdeğin yarı genişliği (giriş örneği)
      const fc = 0.45 * outRate / inRate;                         // giriş hızına göre kesim frekansı
      this.fc = fc;
      this.phases = 512;
      this.table = new Float64Array((this.half * 2 + 1) * this.phases + 1);
      for (let i = 0; i < this.table.length; i++) {
        const d = i / this.phases - this.half;                     // -half..+half
        const x = 2 * fc * d, sinc = d === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
        const w = 0.42 + 0.5 * Math.cos(Math.PI * d / this.half) + 0.08 * Math.cos(2 * Math.PI * d / this.half);   // Blackman
        this.table[i] = Math.abs(d) > this.half ? 0 : 2 * fc * sinc * w;
      }
      this.hist = new Float32Array(0); this.histStart = 0; this.next = 0;   // next: sıradaki çıkış örneğinin giriş konumu
    }
    kernel(d) {
      const p = (d + this.half) * this.phases, i = Math.floor(p), t = p - i;
      return this.table[i] * (1 - t) + this.table[i + 1] * t;
    }
    push(chunk) {
      if (this.pass) return Float32Array.from(chunk);
      const all = new Float32Array(this.hist.length + chunk.length);
      all.set(this.hist); all.set(chunk, this.hist.length);
      const end = this.histStart + all.length;                    // eldeki son giriş örneğinin bir sonrası
      const out = [];
      while (this.next + this.half < end) {
        const x = this.next, c = Math.floor(x);
        let acc = 0;
        for (let j = c - this.half + 1; j <= c + this.half; j++) {
          const k = j - this.histStart;
          if (k >= 0 && k < all.length) acc += all[k] * this.kernel(x - j);
        }
        out.push(acc);
        this.next += this.ratio;
      }
      const keepFrom = Math.max(0, Math.floor(this.next) - this.half - this.histStart);
      this.hist = all.slice(keepFrom);
      this.histStart += keepFrom;
      return Float32Array.from(out);
    }
  }

  /* Mikrofon: kısık sesi yumuşak kazançla büyütür; seviye yine gerçek seviyedir (audio/pitch.py). */
  class LivePitch {
    constructor(sampleRate) {
      this.resampler = new Resampler(sampleRate);
      this.stream = new PitchStream();
      this.peak = 0.05;
    }
    async push(chunk) {
      if (!chunk.length) return [];
      let peak = 0;
      for (let i = 0; i < chunk.length; i++) { const a = Math.abs(chunk[i]); if (a > peak) peak = a; }
      this.peak = Math.max(peak, this.peak * 0.97);
      const gain = Math.min(20, 0.5 / Math.max(this.peak, 1e-4)), gdb = 20 * Math.log10(gain);
      const scaled = new Float32Array(chunk.length);
      for (let i = 0; i < chunk.length; i++) scaled[i] = chunk[i] * gain;
      const frames = await this.stream.push(this.resampler.push(scaled));
      return frames.map(([t, hz, c, db]) => [t, hz, c, db - gdb]);
    }
  }

  /* Bir AudioBuffer'ı (herhangi hız, çok kanal) 16 kHz tek kanala çevirir: tarayıcının kendi yeniden örnekleyicisiyle. */
  async function to16k(buffer, gain = 1) {
    const ch = buffer.numberOfChannels, len = buffer.length, mono = new Float32Array(len);
    for (let c = 0; c < ch; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < len; i++) mono[i] += d[i] / ch; }
    if (gain !== 1) for (let i = 0; i < len; i++) mono[i] *= gain;
    if (buffer.sampleRate === SAMPLE_RATE) return mono;
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(len * SAMPLE_RATE / buffer.sampleRate)), SAMPLE_RATE);
    const src = off.createBufferSource(), b = off.createBuffer(1, len, buffer.sampleRate);
    b.copyToChannel(mono, 0);
    src.buffer = b; src.connect(off.destination); src.start();
    return (await off.startRendering()).getChannelData(0);
  }

  const isLoaded = () => session !== null;
  const api = { SAMPLE_RATE, HOP, FRAME_PERIOD, FMIN, FMAX, load, isLoaded, run, detect, PitchStream, Resampler, LivePitch, to16k };
  root.SwiftF0Web = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
