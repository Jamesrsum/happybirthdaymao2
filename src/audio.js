/* Tiny WebAudio chiptune engine: pulse/square + triangle + noise.
 * All music here is original (simple loops written for this game),
 * except "Happy Birthday" (public domain) used in the rhythm game. */

const NOTE_INDEX = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
function noteFreq(name) {
  // e.g. "C4", "F#5", "Bb3"
  const m = /^([A-G][#b]?)(-?\d)$/.exec(name);
  if (!m) return 0;
  const midi = (parseInt(m[2], 10) + 1) * 12 + NOTE_INDEX[m[1]];
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const Sound = {
  ctx: null, master: null, musicBus: null, sfxBus: null,
  muted: false, waves: {}, noiseBuf: null,
  music: null, timer: null, lastSfx: {},

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) { this.ctx = null; return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(c.destination);
    this.musicBus = c.createGain(); this.musicBus.gain.value = 1; this.musicBus.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 1; this.sfxBus.connect(this.master);
    // ---- Game Boy-style voices -------------------------------------------
    // Pulse channels: 12.5% / 25% / 50% duty with sharp edges (many harmonics).
    const H = 160;
    for (const [name, duty] of [['pulse12', 0.125], ['pulse25', 0.25], ['square', 0.5], ['duty75', 0.75]]) {
      const re = new Float32Array(H), im = new Float32Array(H);
      for (let k = 1; k < H; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      this.waves[name] = c.createPeriodicWave(re, im);
    }
    // Wave channel: 32-step, 4-bit wavetables (the gritty GB bass). Harmonics are taken from a
    // sample-and-hold rendering so the stair-steps (and their buzz) survive.
    const table = (fn, raw) => {
      const steps = raw || [];
      if (!raw) for (let i = 0; i < 32; i++) steps.push(Math.round(fn(i / 32) * 7.5 + 7.5));   // 0..15
      const N = 1024, buf = new Float32Array(N);
      for (let i = 0; i < N; i++) buf[i] = (steps[Math.floor(i * 32 / N)] - 7.5) / 7.5;
      const re = new Float32Array(H), im = new Float32Array(H);
      for (let k = 1; k < H; k++) {
        let sr = 0, si = 0;
        for (let i = 0; i < N; i++) { const ph = 2 * Math.PI * k * i / N; sr += buf[i] * Math.cos(ph); si += buf[i] * Math.sin(ph); }
        re[k] = sr * 2 / N; im[k] = si * 2 / N;
      }
      return c.createPeriodicWave(re, im);
    };
    this.waves.triangle = table(x => (x < 0.5 ? 4 * x - 1 : 3 - 4 * x));
    // The five wave-channel instruments from Pokémon Red/Blue (pret/pokered audio/wave_samples.asm)
    const POKERED_WAVES = [
      [0,2,4,6,8,10,12,14,15,15,15,14,14,13,13,12,12,11,10,9,8,7,6,5,4,4,3,3,2,2,1,1],
      [0,2,4,6,8,10,12,14,14,15,15,15,15,14,14,14,13,13,12,11,10,9,8,7,6,5,4,3,2,2,1,1],
      [1,3,6,9,11,13,14,14,14,14,15,15,15,15,14,13,13,14,15,15,15,15,14,14,14,14,13,11,9,6,3,1],
      [0,2,4,6,8,10,12,13,14,15,15,14,13,14,15,15,14,14,13,12,11,10,9,8,7,6,5,4,3,2,1,0],
      [0,1,2,3,4,5,6,7,8,10,12,13,14,14,15,7,7,15,14,14,13,12,10,8,7,6,5,4,3,2,1,0],
    ];
    POKERED_WAVES.forEach((w, i) => { this.waves['wave' + i] = table(null, w); });
    this.waves.sawtooth = table(x => 2 * x - 1);
    // Noise channel: real LFSR noise (15-bit "long" + 7-bit "short/metallic"), one shift per sample.
    const lfsr = (short) => {
      const len = c.sampleRate;
      const b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
      let r = 0x7fff;
      for (let i = 0; i < len; i++) {
        const bit = (r ^ (r >> 1)) & 1;
        r = (r >> 1) | (bit << 14);
        if (short) r = (r & ~0x40) | (bit << 6);
        d[i] = (r & 1) ? -1 : 1;
      }
      return b;
    };
    this.noiseBuf = lfsr(false);
    this.noiseShort = lfsr(true);
    if (c.state === 'suspended') c.resume();
    // start pending music
    if (this.music && !this.timer) this._startScheduler();
  },

  now() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; },
  hasClock() { return !!this.ctx && this.ctx.state === 'running'; },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.01);
  },

  /* Snap a frequency to what the GB's 11-bit frequency register can actually produce
   * (pulse: 131072/(2048-x), wave: 65536/(2048-x)). High notes go slightly sharp/flat -- authentic. */
  gbFreq(f, wave) {
    const base = wave === 'triangle' || wave === 'sawtooth' || /^wave\d/.test(wave) ? 65536 : 131072;
    const x = Math.max(0, Math.min(2047, Math.round(2048 - base / f)));
    return base / (2048 - x);
  },

  /* Schedule one tone. wave: 'square'|'pulse25'|'pulse12' (pulse ch), 'triangle'|'sawtooth' (wave ch), 'noise'.
   * Envelope is GB-style: instant attack, volume drops in hard 1/15 steps every `pace`/64 s, hard cut at the end.
   *   opts.env = { pace }     -> explicit envelope pace (0 = hold), else derived from opts.decay
   *   noise: opts.highpass/bandpass/lowpass are mapped to LFSR clock rates; opts.short = metallic 7-bit mode */
  tone(wave, freq, t, dur, vol, opts) {
    const c = this.ctx;
    if (!c) return;
    opts = opts || {};
    const bus = opts.bus || this.sfxBus;
    const g = c.createGain();
    const end = t + dur;
    if (wave === 'noise') vol *= 0.5;                          // LFSR noise is full-scale; match old loudness
    let pace = opts.env && opts.env.pace != null ? opts.env.pace : null;
    if (pace == null) pace = opts.decay ? Math.max(1, Math.round(opts.decay * 64 / 15)) : (wave === 'noise' ? 1 : 0);
    // staircase: 15 -> 0
    g.gain.setValueAtTime(vol, t);
    let last = vol;
    if (pace > 0) {
      const stepT = pace / 64;
      for (let k = 1; k <= 15; k++) {
        const tk = t + k * stepT;
        if (tk >= end - 0.002) break;
        last = vol * (15 - k) / 15;
        g.gain.setValueAtTime(last, tk);
      }
    }
    g.gain.setValueAtTime(last, end - 0.002);
    g.gain.linearRampToValueAtTime(0, end);                    // ~2 ms cut to avoid clicks
    let src;
    if (wave === 'noise') {
      src = c.createBufferSource();
      src.buffer = opts.short ? this.noiseShort : this.noiseBuf;
      src.loop = true;
      let rate = opts.rate || 1;
      if (opts.highpass) rate = 4;                               // bright, fast clock (hats)
      else if (opts.bandpass) rate = opts.bandpass / 2500;       // mid clock (snares, gusts)
      else if (opts.lowpass) rate = opts.lowpass / 6000;         // slow clock (crunchy thumps)
      src.playbackRate.value = rate;
      src.connect(g);
    } else {
      src = c.createOscillator();
      if (this.waves[wave]) src.setPeriodicWave(this.waves[wave]);
      else src.type = 'square';
      const f0 = this.gbFreq(freq, wave);
      src.frequency.setValueAtTime(f0, t);
      if (opts.slideTo) {                                        // stepped sweep like channel 1
        const steps = Math.max(2, Math.round(dur * 64));
        const f1 = Math.max(20, opts.slideTo);
        for (let k = 1; k <= steps; k++) {
          src.frequency.setValueAtTime(f0 * Math.pow(f1 / f0, k / steps), t + k * dur / steps);
        }
      }
      if (opts.vibrato) {
        // pokered vibrato: after `delay` frames the pitch toggles between base+up and base-down
        // (frequency-register units) every rate+1 frames. Square LFO = exactly that flicker.
        const v = opts.vibrato === true ? { delay: 6, extent: 2, rate: 4 } : opts.vibrato;
        const isWave = /^wave\d|triangle|sawtooth/.test(wave);
        const hzPerUnit = f0 * f0 / (isWave ? 65536 : 131072);
        const lfo = c.createOscillator(), lg = c.createGain();
        lfo.type = 'square'; lfo.frequency.value = 30 / (v.rate + 1);
        lg.gain.value = hzPerUnit * Math.max(1, v.extent) / 2;
        lfo.connect(lg); lg.connect(src.frequency);
        const vs = t + v.delay / 60;
        if (vs < end) { lfo.start(vs); lfo.stop(end + 0.05); }
      }
      src.connect(g);
    }
    g.connect(bus);
    src.start(t);
    src.stop(end + 0.05);
  },

  /* ---------------- SFX ---------------- */
  sfx(name) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + 0.005;
    const nowMs = performance.now();
    if (this.lastSfx[name] && nowMs - this.lastSfx[name] < 25) return;
    this.lastSfx[name] = nowMs;
    const T = (w, f, dt, d, v, o) => this.tone(w, f, t + dt, d, v, o);
    switch (name) {
      case 'blip': T('pulse25', 1320, 0, 0.025, 0.04); break;
      case 'select': T('pulse25', 990, 0, 0.04, 0.06); T('pulse25', 1480, 0.04, 0.05, 0.06); break;
      case 'cursor': T('pulse25', 1760, 0, 0.03, 0.05); break;
      case 'bump': T('square', 90, 0, 0.09, 0.08, { slideTo: 60 }); break;
      case 'exclaim': T('pulse25', 880, 0, 0.06, 0.07); T('pulse25', 1320, 0.07, 0.06, 0.07); T('pulse25', 1760, 0.14, 0.12, 0.07); break;
      case 'encounter':
        for (let i = 0; i < 8; i++) T('pulse25', i % 2 ? 660 : 880, i * 0.07, 0.06, 0.05);
        break;
      case 'hit':
        T('noise', 0, 0, 0.16, 0.18, { lowpass: 2500 });
        T('square', 220, 0, 0.14, 0.07, { slideTo: 60 });
        break;
      case 'hitSmall': T('noise', 0, 0, 0.08, 0.12, { lowpass: 3500 }); break;
      case 'water':
        for (let i = 0; i < 6; i++) T('noise', 0, i * 0.04, 0.05, 0.08, { bandpass: 1500 + i * 400 });
        break;
      case 'gust': T('noise', 0, 0, 0.35, 0.1, { bandpass: 800, attack: 0.1 }); break;
      case 'growl': T('sawtooth', 160, 0, 0.3, 0.06, { slideTo: 110, vibrato: true }); break;
      case 'faint': T('square', 700, 0, 0.5, 0.07, { slideTo: 90 }); break;
      case 'item': {
        const n = ['C5', 'E5', 'G5', 'C6'];
        n.forEach((x, i) => T('pulse25', noteFreq(x), i * 0.08, i === 3 ? 0.3 : 0.08, 0.06));
        break;
      }
      case 'join': {
        const n = ['G5', 'A5', 'B5', 'D6', 'G6'];
        n.forEach((x, i) => T('pulse25', noteFreq(x), i * 0.07, i === 4 ? 0.25 : 0.07, 0.05));
        break;
      }
      case 'paper': T('noise', 0, 0, 0.08, 0.06, { highpass: 3000 }); break;
      case 'happy': T('pulse25', noteFreq('E6'), 0, 0.06, 0.05); T('pulse25', noteFreq('A6'), 0.07, 0.1, 0.05); break;
      case 'poof': T('noise', 0, 0, 0.25, 0.12, { lowpass: 1200, decay: 0.2 }); T('square', 300, 0, 0.2, 0.04, { slideTo: 1200 }); break;
      case 'spawn': T('pulse25', 300, 0, 0.12, 0.05, { slideTo: 600 }); T('pulse25', 400, 0.1, 0.12, 0.05, { slideTo: 800 }); break;
      case 'gameover': ['E5', 'C5', 'A4', 'E4'].forEach((x, i) => T('square', noteFreq(x), i * 0.18, 0.17, 0.06)); break;
      case 'clear': ['C5', 'E5', 'G5', 'E5', 'G5', 'C6'].forEach((x, i) => T('pulse25', noteFreq(x), i * 0.1, i === 5 ? 0.4 : 0.09, 0.06)); break;
      case 'don':
        T('triangle', 180, 0, 0.16, 0.5, { slideTo: 70 });
        T('noise', 0, 0, 0.06, 0.12, { lowpass: 900 });
        break;
      case 'ka':
        T('noise', 0, 0, 0.09, 0.16, { highpass: 5000, decay: 0.08 });
        T('square', 2400, 0, 0.02, 0.03);
        break;
      case 'grab': T('pulse25', 660, 0, 0.04, 0.05); break;
      default: break;
    }
  },

  /* ---------------- Music sequencer ----------------
   * A song: { bpm, spb (steps per beat), loop, tracks: [{ wave, vol, seq: "C5*2 R E5 ..." , opts }] }
   * Tokens: NOTE[*steps] or R[*steps]; for noise tracks use h (hat), s (snare), k (kick). */
  parse(seq) {
    return seq.trim().split(/\s+/).map(tok => {
      const [n, l] = tok.split('*');
      return { n, len: l ? parseFloat(l) : 1 };
    });
  },
  playMusic(song) {
    if (this.music && this.music.song === song) return;
    this.stopMusic();
    const tracks = song.tracks.map(tr => {
      const intro = tr.intro ? this.parse(tr.intro) : [];
      return { ...tr, notes: intro.concat(this.parse(tr.seq)), loopAt: intro.length, i: 0, next: 0 };
    });
    // sanity check: all tracks same length
    const lens = tracks.map(t => t.notes.reduce((a, b) => a + b.len, 0));
    if (lens.some(l => l !== lens[0])) console.warn('Track lengths differ', song.name, lens);
    this.music = { song, tracks, start: 0 };
    if (this.ctx) this._startScheduler();
  },
  _startScheduler() {
    if (!this.music || !this.ctx) return;
    const t0 = this.ctx.currentTime + 0.08;
    for (const tr of this.music.tracks) { tr.i = 0; tr.next = t0; }
    this.timer = setInterval(() => this._schedule(), 25);
    this._schedule();
  },
  _schedule() {
    const m = this.music;
    if (!m || !this.ctx) return;
    const stepDur = 60 / m.song.bpm / m.song.spb;
    const horizon = this.ctx.currentTime + 0.15;
    // if we fell behind (tab hidden / throttled), restart the loop cleanly instead of bursting notes
    if (m.tracks.some(tr => !tr.done && tr.next < this.ctx.currentTime - 0.05)) {
      for (const tr of m.tracks) { tr.i = tr.loopAt || 0; tr.next = this.ctx.currentTime + 0.05; }
    }
    for (const tr of m.tracks) {
      while (tr.next < horizon) {
        if (tr.i >= tr.notes.length) {
          if (!m.song.loop) { tr.done = true; break; }
          tr.i = tr.loopAt || 0;
        }
        const nt = tr.notes[tr.i++];
        const dur = nt.len * stepDur;
        if (nt.n !== 'R') this._playTrackNote(tr, nt.n, tr.next, dur);
        tr.next += dur;
      }
    }
    if (!m.song.loop && m.tracks.every(t => t.done)) { clearInterval(this.timer); this.timer = null; }
  },
  _playTrackNote(tr, n, t, dur) {
    const bus = this.musicBus;
    if (tr.wave === 'noise') {
      // Gen 1 percussion is sparse LFSR noise: soft ticks, a crunchy snare, a low thud. No real kick.
      if (n === 't') this.tone('noise', 0, t, 0.05, tr.vol * 0.7, { bus, rate: 3, env: { pace: 1 } });
      else if (n === 'h') this.tone('noise', 0, t, 0.03, tr.vol * 0.5, { bus, rate: 5, env: { pace: 1 } });
      else if (n === 's') this.tone('noise', 0, t, 0.16, tr.vol * 1.1, { bus, rate: 0.6, env: { pace: 1 } });
      else if (n === 'k') this.tone('noise', 0, t, 0.08, tr.vol * 1.0, { bus, rate: 0.1, env: { pace: 1 } });
      return;
    }
    const f = noteFreq(n);
    if (!f) return;
    // Legato like the GB engine: a note sounds until the next one retriggers (tiny gap only if gate set).
    const gate = tr.gate != null ? tr.gate : 1;
    const pace = tr.env != null ? tr.env : (/^wave\d|triangle/.test(tr.wave) ? 0 : 2);
    this.tone(tr.wave, f, t, Math.max(0.03, dur * gate), tr.vol,
      { bus, vibrato: tr.vibrato || false, env: { pace } });
  },
  stopMusic() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.music = null;
    // fade out anything already scheduled on the music bus by swapping buses
    if (this.ctx) {
      const old = this.musicBus;
      old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      setTimeout(() => { try { old.disconnect(); } catch (e) { /* ignore */ } }, 400);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 1;
      this.musicBus.connect(this.master);
    }
  },
};

/* ---------------- Songs (original compositions) ----------------
 * Written in the Gen-1 arranging style (after studying pokered's engine data, not its melodies):
 *   Ch1 lead: 50%/75% pulse, plucky fast fade (env 1-5), tiny delayed vibrato
 *   Ch2 counter-line: same duty, short plucks or held notes
 *   Ch3 bass: wave instrument, legato, constant octave jumps
 *   Ch4: sparse noise ticks (routes) or none (battles)
 * Steps are 16th notes (spb 4). Every track in a song must add up to the same length. */
const VIB_ROUTE = { delay: 4, extent: 2, rate: 3 };
const VIB_BATTLE = { delay: 6, extent: 3, rate: 4 };
const VIB_BASS_BUZZ = { delay: 0, extent: 2, rate: 0 };
const bars = (...b) => b.join(' ');
const rep = (str, n) => Array(n).fill(str).join(' ');

const SONGS = {
  // Route theme, C major. 8 bars: C F C G | Am F D7 G
  overworld: {
    name: 'overworld', bpm: 120, spb: 4, loop: true,
    tracks: [
      { wave: 'square', vol: 0.10, env: 2, vibrato: VIB_ROUTE,
        seq: bars('G4*2 C5*6 E5*2 D5*2 C5*2 E5*2', 'F5*2 A5*6 G5*2 F5*2 E5*2 F5*2',
                  'G5*2 E5*6 C5*2 D5*2 E5*2 C5*2', 'D5*2 G4*6 B4*2 C5*2 D5*4',
                  'E5*2 A5*6 G5*2 A5*2 B5*2 C6*2', 'A5*2 F5*6 E5 F5 A5*2 C6*4',
                  'B5*2 A5*6 F#5*2 G5*2 A5*2 F#5*2', 'G5*8 D5*2 E5*2 F5*2 B4*2') },
      { wave: 'square', vol: 0.065, env: 1,
        seq: bars(rep('E4 G4 C5*2 G4*2 E4*2', 2), rep('F4 A4 C5*2 A4*2 F4*2', 2),
                  rep('E4 G4 C5*2 G4*2 E4*2', 2), rep('D4 G4 B4*2 G4*2 D4*2', 2),
                  rep('E4 A4 C5*2 A4*2 E4*2', 2), rep('F4 A4 C5*2 A4*2 F4*2', 2),
                  rep('D4 F#4 C5*2 F#4*2 D4*2', 2), rep('D4 G4 B4*2 G4*2 D4*2', 2)) },
      { wave: 'wave3', vol: 0.13, vibrato: { delay: 8, extent: 2, rate: 5 },
        seq: bars('C3*4 C4*4 C3*4 C4*4', 'F2*4 F3*4 F2*4 F3*4', 'C3*4 C4*4 C3*4 C4*4', 'G2*4 G3*4 G2*4 G3*4',
                  'A2*4 A3*4 A2*4 A3*4', 'F2*4 F3*4 F2*4 F3*4', 'D3*4 D4*4 D3*4 C4*4', 'G2*4 G3*4 B2*4 D3*4') },
      { wave: 'noise', vol: 0.07,
        seq: rep('t*2 R*2 t*2 R*2 t*2 R*2 t t R*2', 8) },
    ],
  },
  // Trainer battle, A minor. Chromatic intro run, then 8 bars: Am Am F G | Am Am Dm E. No drums.
  battle: {
    name: 'battle', bpm: 150, spb: 4, loop: true,
    tracks: [
      { wave: 'duty75', vol: 0.10, env: 5, vibrato: VIB_BATTLE,
        intro: 'A5 G#5 G5 F#5 F5 E5 D#5 D5 C#5 C5 B4 A#4 A4 G#4 G4 F#4',
        seq: bars('A4*2 C5*2 E5*4 D5*2 C5*2 B4*4', 'C5*6 A4*2 R*2 E5*2 A5*4',
                  'G5*4 F5*2 E5*2 F5*6 A5*2', 'G5*8 R*2 D5*2 E5*2 F5*2',
                  'E5*4 A5*2 G5*2 E5*6 C5*2', 'D5*2 E5*2 C5*4 A4*6 R*2',
                  'F5*2 E5*2 D5*4 A5*6 F5*2', 'E5*4 G#5*4 B5*4 E6*4') },
      { wave: 'duty75', vol: 0.06, env: 2, vibrato: { delay: 10, extent: 2, rate: 5 },
        intro: 'E5 D#5 D5 C#5 C5 B4 A#4 A4 G#4 G4 F#4 F4 E4 D#4 D4 C#4',
        seq: bars('C5*8 A4*4 E4*2 A4*2', 'C5*8 A4*4 E4*2 A4*2', 'C5*8 A4*4 F4*2 A4*2', 'B4*8 G4*4 D4*2 G4*2',
                  'C5*8 A4*4 E4*2 A4*2', 'E5*8 C5*4 A4*2 C5*2', 'A4*8 F4*4 D4*2 F4*2', 'B4*8 G#4*4 E4*2 G#4*2') },
      { wave: 'wave4', vol: 0.13, vibrato: VIB_BASS_BUZZ,
        intro: rep('A2*2 A3*2', 4),
        seq: bars(rep('A2*2 A3*2', 4), rep('A2*2 A3*2', 4), rep('F2*2 F3*2', 4), rep('G2*2 G3*2', 4),
                  rep('A2*2 A3*2', 4), rep('A2*2 A3*2', 4), rep('D2*2 D3*2', 4), 'E2*2 E3*2 E2*2 E3*2 G#2*2 G#3*2 B2*2 B3*2') },
    ],
  },
  // Victory fanfare-loop, C major.
  victory: {
    name: 'victory', bpm: 132, spb: 4, loop: true,
    tracks: [
      { wave: 'square', vol: 0.10, env: 3, vibrato: VIB_ROUTE,
        seq: bars('G5*2 G5*2 G5*2 E5*2 C6*8', 'B5*2 A5*2 G5*2 A5*2 G5*8', 'F5*2 E5*2 D5*2 F5*2 E5*4 C5*4', 'D5*4 B4*4 C5*8') },
      { wave: 'square', vol: 0.06, env: 1,
        seq: bars(rep('E4 G4 C5*2', 4), rep('D4 G4 B4*2', 4), rep('F4 A4 D5*2', 2) + ' ' + rep('E4 G4 C5*2', 2), rep('D4 G4 B4*2', 2) + ' ' + rep('E4 G4 C5*2', 2)) },
      { wave: 'wave3', vol: 0.13,
        seq: bars(rep('C3*2 C4*2', 4), rep('G2*2 G3*2', 4), 'D3*2 D4*2 D3*2 D4*2 C3*2 C4*2 C3*2 C4*2', 'G2*2 G3*2 G2*2 G3*2 C3*2 C4*2 C3*4') },
      { wave: 'noise', vol: 0.06, seq: rep('t*2 R*2 t*2 R*2 t*2 R*2 t*2 R*2', 4) },
    ],
  },
  // Soft ending theme, C major, slower; wave instrument 0 = the mellowest bass.
  ending: {
    name: 'ending', bpm: 84, spb: 4, loop: true,
    tracks: [
      { wave: 'square', vol: 0.09, env: 4, vibrato: { delay: 10, extent: 2, rate: 4 },
        seq: bars('G5*6 E5*2 C5*4 E5*4', 'F5*8 A5*8', 'G5*6 E5*2 D5*4 C5*4', 'D5*16',
                  'G5*6 E5*2 C5*4 E5*4', 'F5*8 A5*4 C6*4', 'B5*4 G5*4 A5*4 B5*4', 'C6*16') },
      { wave: 'pulse25', vol: 0.05, env: 2,
        seq: bars(rep('E4*2 G4*2 C5*2 G4*2', 2), rep('F4*2 A4*2 C5*2 A4*2', 2), rep('E4*2 G4*2 C5*2 G4*2', 2), rep('D4*2 G4*2 B4*2 G4*2', 2),
                  rep('E4*2 G4*2 C5*2 G4*2', 2), rep('F4*2 A4*2 C5*2 A4*2', 2), rep('D4*2 G4*2 B4*2 G4*2', 2), rep('E4*2 G4*2 C5*2 G4*2', 2)) },
      { wave: 'wave0', vol: 0.12,
        seq: bars('C3*8 G2*8', 'F2*8 A2*8', 'C3*8 A2*8', 'G2*8 B2*8', 'C3*8 E3*8', 'F2*8 A2*8', 'G2*8 G2*8', 'C3*16') },
    ],
  },
  title: null, // set below (reuses ending theme at a brighter tempo)
};
SONGS.title = Object.assign({}, SONGS.ending, { name: 'title', bpm: 100 });
SONGS.wooloo = Object.assign({}, SONGS.overworld, { name: 'wooloo', bpm: 144 });
