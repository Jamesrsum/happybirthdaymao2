/* WOOPER rhythm minigame (Taiko-style) to "Happy Birthday" (public domain). */

const RH = {
  BPM: 100,
  HIT_X: 34, LANE_Y: 44, LANE_TOP: 30, LANE_H: 28,
  SPEED: 130,          // px per second
  GOOD: 0.055, OK: 0.12,
};
RH.BEAT = 60 / RH.BPM;

// Happy Birthday melody in 3/4: [note, beats]. Starts with the pickup.
const HB_MELODY = [
  ['G4', 0.75], ['G4', 0.25],
  ['A4', 1], ['G4', 1], ['C5', 1],
  ['B4', 2], ['G4', 0.75], ['G4', 0.25],
  ['A4', 1], ['G4', 1], ['D5', 1],
  ['C5', 2], ['G4', 0.75], ['G4', 0.25],
  ['G5', 1], ['E5', 1], ['C5', 1],
  ['B4', 1], ['A4', 1], ['F5', 0.75], ['F5', 0.25],
  ['E5', 1], ['C5', 1], ['D5', 1],
  ['C5', 3],
];
// chord per bar (8 bars): [bass, chord tones]
const HB_CHORDS = [
  ['C3', ['E4', 'G4']], ['G2', ['F4', 'B4']], ['G2', ['F4', 'B4']], ['C3', ['E4', 'G4']],
  ['C3', ['E4', 'Bb4']], ['F2', ['A4', 'C5']], ['G2', ['F4', 'B4']], ['C3', ['E4', 'G4']],
];

function buildRhythmChart() {
  const notes = [];      // chart notes {t, type}
  const music = [];      // scheduled tones {wave, note, beat, beats, vol}
  // count-in: two ticks, pickup lands on beat 2
  music.push({ wave: 'hat', beat: 0 }, { wave: 'hat', beat: 1 });
  const passStarts = [2, 26];
  passStarts.forEach((S, pass) => {
    let b = S, prevF = 0;
    HB_MELODY.forEach(([n, len], i) => {
      const last = i === HB_MELODY.length - 1;
      let playLen = len;
      if (last && pass === 0) playLen = 2; // make room for the 2nd pickup
      music.push({ wave: 'pulse25', note: n, beat: b, beats: playLen * 0.92, vol: 0.06 });
      if (pass === 1) music.push({ wave: 'pulse12', note: up12(n), beat: b, beats: playLen * 0.85, vol: 0.025 });
      const f = noteFreq(n);
      let type;
      if (len < 0.5) type = 'ka';
      else if (len >= 2) type = 'don';
      else type = f > prevF ? 'ka' : 'don';
      if (i === 0) type = 'don';
      notes.push({ beat: b, type });
      if (pass === 1) {
        if (len === 2) notes.push({ beat: b + 1, type: 'ka' });
        if (last) { notes.push({ beat: b + 1, type: 'don' }); notes.push({ beat: b + 2, type: 'don' }); }
        if (len === 1 && (i === 15 || i === 21)) notes.push({ beat: b + 0.5, type: 'ka' });
      }
      prevF = f;
      b += len;
    });
    // accompaniment: oom-pah-pah
    for (let k = 0; k < 8; k++) {
      const bar = S + 1 + k * 3;
      const [bass, chord] = HB_CHORDS[k];
      music.push({ wave: 'triangle', note: bass, beat: bar, beats: 0.7, vol: 0.16 });
      for (const beatOff of [1, 2]) {
        if (pass === 0 && k === 7 && beatOff === 2) continue;
        for (const c of chord) music.push({ wave: 'pulse12', note: c, beat: bar + beatOff, beats: 0.4, vol: 0.022 });
      }
      music.push({ wave: 'kick', beat: bar });
      music.push({ wave: 'hat', beat: bar + 1 }); music.push({ wave: 'hat', beat: bar + 2 });
    }
  });
  // final chord
  const endBeat = 26 + 25;
  music.push({ wave: 'triangle', note: 'C3', beat: endBeat, beats: 2, vol: 0.16 });
  for (const c of ['C5', 'E5', 'G5', 'C6']) music.push({ wave: 'pulse12', note: c, beat: endBeat, beats: 2, vol: 0.02 });
  notes.push({ beat: endBeat, type: 'don' });
  notes.sort((a, b) => a.beat - b.beat);
  return { notes, music, endBeat: endBeat + 2 };
}
function up12(n) {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(n);
  return m ? m[1] + (parseInt(m[2], 10) + 1) : n;
}

const RhythmGame = {
  enter() {
    const c = buildRhythmChart();
    this.notes = c.notes.map(n => ({ t: n.beat * RH.BEAT, type: n.type, judged: false, res: null }));
    this.musicEvents = c.music;
    this.songEnd = c.endBeat * RH.BEAT;
    this.state = 'intro';
    this.start = 0;
    this.combo = 0; this.maxCombo = 0;
    this.counts = { GOOD: 0, OK: 0, MISS: 0 };
    this.popups = [];
    this.tamb = { t: 0, kind: null };
    this.dancing = 1;
    this.resultT = 0;
    this.lily = [[8, 128], [104, 92], [200, 140], [150, 118], [60, 150], [222, 96]];
    // woopers: back row + front row
    const spots = [[18, 64], [92, 62], [166, 64], [44, 100], [118, 102], [190, 98]];
    const order = [1, 4, 0, 5, 2, 3]; // who starts dancing first, second...
    this.woopers = spots.map(([x, y], i) => ({
      bx: x, by: y, x, y, vx: rand(0.2, 0.4) * (Math.random() < 0.5 ? -1 : 1), rank: order.indexOf(i),
      hop: randInt(0, 40), heart: 0,
    }));
    Sound.stopMusic();
  },

  /* Song clock. Uses the WebAudio clock (in sync with the music); falls back to
   * performance.now() if there is no audio or the audio clock stalls. */
  now() {
    if (this.clock === 'perf' || !Sound.ctx) return performance.now() / 1000 - this.startPerf;
    const lat = Sound.ctx.outputLatency || Sound.ctx.baseLatency || 0;
    return Sound.ctx.currentTime - this.start - lat;
  },
  watchClock() {
    if (this.clock !== 'audio' || !Sound.ctx) return;
    const ct = Sound.ctx.currentTime;
    if (ct === this.lastCT) this.stall++; else { this.stall = 0; this.lastCT = ct; this.lastNow = this.now(); this.lastPerf = performance.now() / 1000; }
    if (this.stall > 40) {
      // audio clock is frozen: continue on the performance clock from where we were
      this.clock = 'perf';
      this.startPerf = this.lastPerf - this.lastNow;
    }
  },

  begin() {
    Sound.unlock();
    this.state = 'play';
    this.startPerf = performance.now() / 1000 + 0.6;
    this.clock = Sound.ctx ? 'audio' : 'perf';
    this.stall = 0; this.lastCT = -1; this.lastNow = -0.6; this.lastPerf = performance.now() / 1000;
    this.start = (Sound.ctx ? Sound.ctx.currentTime : 0) + 0.6;
    if (!Sound.ctx) return;
    const bus = Sound.musicBus;
    for (const e of this.musicEvents) {
      const t = this.start + e.beat * RH.BEAT;
      if (e.wave === 'hat') Sound.tone('noise', 0, t, 0.03, 0.04, { bus, highpass: 7000 });
      else if (e.wave === 'kick') Sound.tone('square', 160, t, 0.07, 0.09, { bus, slideTo: 50, env: { pace: 1 } });
      else Sound.tone(e.wave, noteFreq(e.note), t, e.beats * RH.BEAT * 0.92, e.vol,
        { bus, env: { pace: e.wave === 'triangle' ? 0 : 4 }, vibrato: e.wave !== 'triangle' && e.beats * RH.BEAT > 0.3 });
    }
  },

  update() {
    if (this.state === 'intro') {
      if (Input.pressed('a') || Input.mouse.pressed) { Input.consume(); Sound.sfx('select'); this.begin(); }
      this.animWoopers(-1);
      return;
    }
    this.watchClock();
    const now = this.now();
    if (this.state === 'play') {
      // input
      const don = Input.keyPressed('KeyF') || Input.keyPressed('KeyJ');
      const ka = Input.keyPressed('KeyD') || Input.keyPressed('KeyK');
      if (don) this.hit('don', now);
      if (ka) this.hit('ka', now);
      // misses
      for (const n of this.notes) {
        if (!n.judged && now > n.t + RH.OK) { n.judged = true; n.res = 'MISS'; this.judge('MISS'); }
      }
      // dancing woopers increase with progress and hits
      const progress = clamp(now / this.songEnd, 0, 1);
      const hitFrac = (this.counts.GOOD + this.counts.OK * 0.7) / this.notes.length;
      let target = 1 + Math.floor(5 * clamp(0.5 * progress + 0.75 * hitFrac, 0, 1));
      if (progress > 0.88) target = 6;
      if (target > this.dancing) {
        this.dancing = Math.min(6, target);
        const w = this.woopers.find(w => w.rank === this.dancing - 1);
        if (w) w.heart = 50;
      }
      if (now > this.songEnd + 1.2) {
        this.state = 'result'; this.resultT = 0; this.dancing = 6;
        Sound.sfx('clear');
      }
    } else if (this.state === 'result') {
      this.resultT++;
      if (this.resultT > 50 && (Input.pressed('a') || Input.mouse.pressed)) {
        Input.consume(); Sound.sfx('select');
        this.state = 'done';
        Fade.start(() => OW.resume('rhythmDone'), { dur: 20 });
      }
    }
    if (this.tamb.t > 0) this.tamb.t--;
    for (const p of this.popups) p.t++;
    this.popups = this.popups.filter(p => p.t < 30);
    this.animWoopers(now);
  },

  hit(type, now) {
    Sound.sfx(type);
    this.tamb = { t: 8, kind: type };
    // earliest unjudged note of this type within the OK window
    let best = null;
    for (const n of this.notes) {
      if (n.judged) continue;
      if (n.t - now > RH.OK) break;
      if (n.type === type && Math.abs(n.t - now) <= RH.OK) { best = n; break; }
    }
    if (!best) return;
    best.judged = true;
    best.res = Math.abs(best.t - now) <= RH.GOOD ? 'GOOD' : 'OK';
    this.judge(best.res);
  },

  judge(res) {
    this.counts[res]++;
    if (res === 'MISS') this.combo = 0;
    else { this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); }
    this.popups.push({ s: res, t: 0 });
  },

  animWoopers(now) {
    for (const w of this.woopers) {
      if (w.heart > 0) w.heart--;
      const dancing = this.state === 'result' || (now >= 0 && w.rank < this.dancing);
      w.dancing = dancing;
      if (!dancing) {
        // pace around
        w.x += w.vx;
        if (w.x < w.bx - 16 || w.x > w.bx + 16) w.vx = -w.vx;
        w.hop = (w.hop + 1) % 40;
      } else {
        w.x += (w.bx - w.x) * 0.1;
      }
    }
  },

  wooperFrame(w, now) {
    if (!w.dancing) return { img: IMG.wp_c, dy: w.hop < 20 ? 0 : -1, flip: w.vx < 0 };
    const beat = this.state === 'result' ? Game.frame / 36 : now / RH.BEAT;
    const h = ((Math.floor(beat * 2) % 6) + 6) % 6;
    const seq = [IMG.wp_sq, IMG.wp_c, IMG.wp_l, IMG.wp_c, IMG.wp_r, IMG.wp_c];
    return { img: seq[h], dy: h === 0 ? 1 : (h % 2 ? -2 : 0), flip: false };
  },

  draw() {
    // pond backdrop
    for (let y = 0; y < H; y += TILE) for (let x = 0; x < W; x += TILE) {
      let t = 'water';
      if (y === 0) t = (x / TILE) % 3 === 0 ? 'tallgrass' : 'grass';
      else if (y === TILE) t = 'shore_n';
      drawTile(t, x, y);
    }
    for (const [x, y] of this.lily) drawImg(IMG.lilypad, x, y);
    const now = this.state === 'intro' ? -1 : this.now();

    // woopers (sorted by y)
    const ws = this.woopers.slice().sort((a, b) => a.by - b.by);
    for (const w of ws) {
      const f = this.wooperFrame(w, now);
      const im = f.img;
      const iw = ready(im) ? im.width : 56;
      drawImg(im, w.x + (56 - iw) / 2, w.y + f.dy, f.flip);
      if (w.heart > 0) drawText('♥', w.x + 25, w.y - 8 - (50 - w.heart) / 5, '#e04870');
    }

    // lane
    ctx.fillStyle = 'rgba(24,24,40,0.78)';
    ctx.fillRect(0, RH.LANE_TOP, W, RH.LANE_H);
    ctx.fillStyle = '#f8f8f8';
    ctx.fillRect(0, RH.LANE_TOP, W, 1); ctx.fillRect(0, RH.LANE_TOP + RH.LANE_H - 1, W, 1);
    // tambourine at the hit circle
    const ti = IMG.tambourine;
    const shake = this.tamb.t > 0 ? (this.tamb.kind === 'ka' ? (this.tamb.t % 2 ? 2 : -2) : 0) : 0;
    const grow = this.tamb.t > 4 && this.tamb.kind === 'don' ? 2 : 0;
    if (ready(ti)) {
      ctx.drawImage(ti, Math.round(RH.HIT_X - ti.width / 2 - grow / 2 + shake), Math.round(RH.LANE_Y - ti.height / 2 - grow / 2), ti.width + grow, ti.height + grow);
    }
    // notes
    if (this.state !== 'intro') {
      for (let i = this.notes.length - 1; i >= 0; i--) {
        const n = this.notes[i];
        if (n.judged && n.res !== 'MISS') continue;
        const x = RH.HIT_X + (n.t - now) * RH.SPEED;
        if (x > W + 16 || x < -16) continue;
        const im = n.type === 'don' ? IMG.note_don : IMG.note_ka;
        const iw = ready(im) ? im.width : 16, ih = ready(im) ? im.height : 16;
        if (n.res === 'MISS') ctx.globalAlpha = 0.4;
        drawImg(im, x - iw / 2, RH.LANE_Y - ih / 2);
        ctx.globalAlpha = 1;
      }
    }
    // hit ring
    const ringCol = this.tamb.t > 0 ? (this.tamb.kind === 'don' ? '#e04838' : '#3878e0') : '#f8d870';
    ctx.strokeStyle = ringCol; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(RH.HIT_X + 0.5, RH.LANE_Y + 0.5, 12, 0, Math.PI * 2); ctx.stroke();

    // judgement popups + combo
    for (const p of this.popups.slice(-1)) {
      const col = p.s === 'GOOD' ? '#f8d030' : p.s === 'OK' ? '#f8f8f8' : '#9090a8';
      ctx.fillStyle = 'rgba(24,24,40,0.6)';
      const tw = measureText(p.s);
      const y = RH.LANE_TOP - 11 - Math.min(4, p.t / 2);
      ctx.fillRect(RH.HIT_X - tw / 2 - 2, y - 1, tw + 4, 10);
      drawText(p.s, RH.HIT_X - tw / 2, y, col);
    }
    if (this.combo >= 2) {
      const s = this.combo + ' COMBO';
      ctx.fillStyle = 'rgba(24,24,40,0.6)';
      ctx.fillRect(RH.HIT_X - 18, RH.LANE_TOP + RH.LANE_H + 1, measureText(s) + 4, 10);
      drawText(s, RH.HIT_X - 16, RH.LANE_TOP + RH.LANE_H + 2, '#f8f8f8');
    }
    // progress bar
    if (this.state !== 'intro') {
      const p = clamp(now / this.songEnd, 0, 1);
      ctx.fillStyle = 'rgba(24,24,40,0.6)'; ctx.fillRect(60, 3, 120, 6);
      ctx.fillStyle = '#e04870'; ctx.fillRect(61, 4, Math.round(118 * p), 4);
    }

    if (this.state === 'intro') {
      const lines = [];
      TEXT.rhythmHint.forEach((m, mi) => { for (const l of wrapText(fmt(m), 196)) lines.push([l, mi]); });
      const h = lines.length * 11 + 34, y0 = 70;
      drawBox(12, y0, 216, h);
      const cols = ['#c03828', '#2858b8'];
      lines.forEach(([l, mi], i) => drawText(l, 22, y0 + 10 + i * 11, cols[mi] || COLOR_TEXT));
      if (Math.floor(Game.frame / 20) % 2 === 0) drawTextCentered('Press ENTER to start', 120, y0 + h - 18);
    } else if (this.state === 'result' || this.state === 'done') {
      drawBox(28, 62, 184, 70);
      drawTextCentered(fmt(TEXT.rhythmResult), 120, 72);
      drawText('GOOD ' + this.counts.GOOD, 44, 88, '#b08018');
      drawText('OK ' + this.counts.OK, 104, 88);
      drawText('MISS ' + this.counts.MISS, 150, 88, '#707088');
      drawTextCentered('MAX COMBO ' + this.maxCombo, 120, 102);
      if (this.resultT > 50 && Math.floor(Game.frame / 20) % 2 === 0) drawTextCentered('Press ENTER', 120, 117);
    }
  },
};
