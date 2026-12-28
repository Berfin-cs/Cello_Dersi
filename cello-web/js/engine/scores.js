"use strict";
/* MIDI ve MusicXML okuyucu (score/parser.py'nin karşılığı). Notalar doğrudan dosyadan okunur; sesten tahmin yok.
   Döner: { raw: [[midi, başlangıç_vuruşu, süre_vuruş]], tempos: [[vuruş, bpm]], bar: ölçüdeki dörtlük sayısı } */
(function (root) {
  const { monophonic } = root.CelloCore;

  /* ---------- MIDI ---------- */
  function parseMidi(buf) {
    const d = new DataView(buf), u8 = new Uint8Array(buf);
    const str = (o, n) => String.fromCharCode(...u8.subarray(o, o + n));
    if (u8.length < 14 || str(0, 4) !== "MThd") throw new Error("MIDI dosyası değil.");
    const hlen = d.getUint32(4), ntrks = d.getUint16(10), division = d.getUint16(12);
    if (division & 0x8000) throw new Error("Bu MIDI zaman biçimi (SMPTE) desteklenmiyor.");
    const events = [];                                  // [mutlak tick, iz sırası, olay sırası, olay]
    let off = 8 + hlen;
    for (let tr = 0; tr < ntrks && off + 8 <= u8.length; tr++) {
      if (str(off, 4) !== "MTrk") throw new Error("MIDI dosyası bozuk.");
      const len = d.getUint32(off + 4);
      let p = off + 8, tick = 0, status = 0, k = 0;
      const end = Math.min(p + len, u8.length);
      const vlq = () => { let v = 0, b; do { b = u8[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80 && p < end); return v; };
      while (p < end) {
        tick += vlq();
        let s = u8[p];
        if (s & 0x80) p++; else s = status;            // koşan durum (running status)
        if (s === 0xff) {
          const type = u8[p++], l = vlq();
          if (type === 0x51 && l === 3) events.push([tick, tr, k++, { type: "tempo", us: (u8[p] << 16) | (u8[p + 1] << 8) | u8[p + 2] }]);
          if (type === 0x58 && l >= 2) events.push([tick, tr, k++, { type: "sig", num: u8[p], den: 2 ** u8[p + 1] }]);
          p += l;
        } else if (s === 0xf0 || s === 0xf7) {
          p += vlq();
        } else {
          status = s;
          const hi = s & 0xf0, ch = s & 0x0f;
          const n1 = hi === 0xc0 || hi === 0xd0 ? 1 : 2;
          const a = u8[p], b = u8[p + 1];
          p += n1;
          if (hi === 0x90 || hi === 0x80) events.push([tick, tr, k++, { type: hi === 0x90 && b > 0 ? "on" : "off", ch, note: a }]);
        }
      }
      off = off + 8 + len;
    }
    events.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    const active = new Map(), notes = [], tempos = [];
    let bar = null;
    for (const [tick, , , e] of events) {
      const beat = tick / division;
      if (e.type === "sig") { if (bar === null) bar = e.num * 4 / e.den; }
      else if (e.type === "tempo") tempos.push([beat, 60e6 / e.us]);
      else if (e.ch !== 9) {
        const key = `${e.ch}:${e.note}`;
        if (e.type === "on") { if (!active.has(key)) active.set(key, []); active.get(key).push(beat); }
        else if (active.get(key) && active.get(key).length) { const start = active.get(key).shift(); notes.push([e.note, start, beat - start]); }
      }
    }
    return { raw: monophonic(notes), tempos, bar: bar || 4 };
  }

  /* ---------- MusicXML ---------- */
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const kid = (el, name) => { for (const c of el.children) if (c.localName === name) return c; return null; };
  const kids = (el, name) => [...el.children].filter(c => c.localName === name);
  const num = (el, name, def = null) => { const c = el && kid(el, name); return c ? parseFloat(c.textContent) : def; };
  const BEAT_UNIT = { whole: 4, half: 2, quarter: 1, eighth: 0.5, "16th": 0.25 };

  /* Tekrar işaretlerini açar: ileri/geri tekrar çizgileri ve 1./2. dolanımlar (volta). */
  function playOrder(measures) {
    const order = [];
    let startRepeat = 0, i = 0, pass = 1, jumpedFrom = -1;
    const guard = measures.length * 8;
    while (i < measures.length && order.length < guard) {
      const m = measures[i];
      const barlines = kids(m, "barline");
      if (barlines.some(b => kid(b, "repeat")?.getAttribute("direction") === "forward") && pass === 1) startRepeat = i;
      const ending = barlines.map(b => kid(b, "ending")).find(Boolean);
      const numbers = ending ? ending.getAttribute("number").split(/[,\s]+/).map(Number) : null;
      if (!numbers && jumpedFrom >= 0 && i > jumpedFrom) { pass = 1; jumpedFrom = -1; }   // tekrarlanan bölgeden çıktık
      const play = !numbers || numbers.includes(pass);
      if (play) order.push(m);
      const back = barlines.map(b => kid(b, "repeat")).find(r => r && r.getAttribute("direction") === "backward");
      const times = back ? +(back.getAttribute("times") || 2) : 0;
      if (back && play && pass < times) { jumpedFrom = i; pass += 1; i = startRepeat; continue; }
      i += 1;
    }
    return order;
  }

  function parseMusicXml(text) {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("MusicXML dosyası okunamadı.");
    let part = doc.getElementsByTagName("part")[0];
    if (!part) throw new Error("MusicXML dosyasında bölüm (part) yok.");
    let divisions = 1, cursor = 0, lastStart = 0, bar = null;
    const events = [], tempos = [], open = new Map();   // açık bağlar: midi -> olay
    const addTempo = (beat, bpm) => {                    // tekrarda aynı tempo yeniden yazılmasın
      if (!(bpm > 0)) return;
      if (tempos.length && tempos[tempos.length - 1][1] === bpm) return;
      if (tempos.length && tempos[tempos.length - 1][0] === beat) tempos[tempos.length - 1][1] = bpm;
      else tempos.push([beat, bpm]);
    };
    for (const m of playOrder(kids(part, "measure"))) {
      for (const el of m.children) {
        const tag = el.localName;
        if (tag === "attributes") {
          divisions = num(el, "divisions", divisions);
          const time = kid(el, "time");
          if (time && bar === null && kid(time, "beats")) bar = num(time, "beats") * 4 / num(time, "beat-type", 4);
        } else if (tag === "direction" || tag === "sound") {
          const sound = tag === "sound" ? el : kid(el, "sound");
          if (sound && sound.getAttribute("tempo")) addTempo(cursor, parseFloat(sound.getAttribute("tempo")));
          else if (tag === "direction") {
            const met = el.getElementsByTagName("metronome")[0];
            if (met && kid(met, "per-minute")) {
              const unit = BEAT_UNIT[kid(met, "beat-unit")?.textContent.trim()] || 1;
              const dots = kids(met, "beat-unit-dot").length;
              addTempo(cursor, parseFloat(kid(met, "per-minute").textContent) * unit * (dots ? 1.5 : 1));
            }
          }
        } else if (tag === "backup") {
          cursor -= num(el, "duration", 0) / divisions;
        } else if (tag === "forward") {
          cursor += num(el, "duration", 0) / divisions;
        } else if (tag === "note") {
          if (kid(el, "grace") || kid(el, "cue")) continue;
          const dur = num(el, "duration", 0) / divisions;
          const chord = !!kid(el, "chord");
          const start = chord ? lastStart : cursor;
          if (!chord) { lastStart = cursor; cursor += dur; }
          const pitch = kid(el, "pitch");
          if (!pitch || kid(el, "rest")) continue;
          const midi = 12 * (num(pitch, "octave") + 1) + STEP[kid(pitch, "step").textContent.trim()] + Math.round(num(pitch, "alter", 0));
          const ties = kids(el, "tie").map(t => t.getAttribute("type"));
          if (ties.includes("stop") && open.has(midi)) {
            const ev = open.get(midi);
            ev[2] += dur;                               // bağ: süreleri topla
            if (!ties.includes("start")) open.delete(midi);
            continue;
          }
          const ev = [midi, start, dur];
          events.push(ev);
          if (ties.includes("start")) open.set(midi, ev);
        }
      }
    }
    return { raw: monophonic(events), tempos, bar: bar || 4 };
  }

  /* .mxl: sıkıştırılmış MusicXML. Tarayıcının yerleşik açıcısıyla (DecompressionStream). */
  async function unzipMxl(buf) {
    const u8 = new Uint8Array(buf), d = new DataView(buf), files = new Map();
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (d.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error(".mxl dosyası açılamadı.");
    let p = d.getUint32(eocd + 16, true);
    const count = d.getUint16(eocd + 10, true), dec = new TextDecoder();
    for (let k = 0; k < count; k++) {
      const method = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true);
      const nlen = d.getUint16(p + 28, true), elen = d.getUint16(p + 30, true), clen = d.getUint16(p + 32, true);
      const local = d.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      files.set(name, { method, size, local });
      p += 46 + nlen + elen + clen;
    }
    async function read(name) {
      const f = files.get(name);
      const lp = f.local, start = lp + 30 + d.getUint16(lp + 26, true) + d.getUint16(lp + 28, true);
      const data = u8.subarray(start, start + f.size);
      if (f.method === 0) return dec.decode(data);
      if (f.method !== 8) throw new Error(".mxl dosyasının sıkıştırma biçimi desteklenmiyor.");
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(stream).text();
    }
    let rootFile = null;
    if (files.has("META-INF/container.xml")) {
      const c = new DOMParser().parseFromString(await read("META-INF/container.xml"), "application/xml");
      rootFile = c.getElementsByTagName("rootfile")[0]?.getAttribute("full-path");
    }
    if (!rootFile || !files.has(rootFile)) rootFile = [...files.keys()].find(n => !n.startsWith("META-INF") && /\.(xml|musicxml)$/i.test(n));
    if (!rootFile) throw new Error(".mxl içinde nota dosyası bulunamadı.");
    return read(rootFile);
  }

  async function parseScore(file) {
    const ext = (file.name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
    const buf = await file.arrayBuffer();
    if (ext === ".mid" || ext === ".midi") return parseMidi(buf);
    if (ext === ".mxl") return parseMusicXml(await unzipMxl(buf));
    if (ext === ".musicxml" || ext === ".xml") return parseMusicXml(new TextDecoder().decode(buf));
    throw new Error("Desteklenen dosyalar: MIDI (.mid), MusicXML (.musicxml, .xml, .mxl) ve ses (.wav, .mp3, .flac, .ogg).");
  }

  const api = { parseMidi, parseMusicXml, unzipMxl, parseScore };
  root.CelloScores = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
