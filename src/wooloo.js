/* WOOLOO herd minigame: drag GRASS / REPEL onto the right WOOLOO. */

const WL_BOUNDS = { x0: 26, x1: 214, y0: 34, y1: 108 };
const HUD = { x: 0, y: 126, w: 132, h: 34 };
const SLOTS = [
  { item: 'grass', x: 4, y: 128, w: 58, h: 30, icon: 'it_grass', label: 'GRASS' },
  { item: 'repel', x: 64, y: 128, w: 62, h: 30, icon: 'it_repel', label: 'REPEL' },
];

const WoolooGame = {
  bg: null,
  enter() {
    if (!this.bg) this.buildBg();
    this.reset();
    this.state = 'intro';
    this.hintLines = [];
    for (const m of TEXT.woolooHint) for (const l of wrapText(fmt(m), 196)) this.hintLines.push(l);
    Sound.playMusic(SONGS.wooloo);
  },

  buildBg() {
    const [c, cx] = makeCanvas(W, H);
    const rng = mulberry32(777);
    const img = IMG.tiles, idx = MapData.tileIndex;
    if (!Object.keys(idx).length && JSON_DATA.tiles) JSON_DATA.tiles.forEach((n, i) => { idx[n] = i; });
    for (let y = 0; y < H / TILE; y++) for (let x = 0; x < W / TILE; x++) {
      let t = rng() < 0.3 ? 'grass2' : 'grass';
      if ((y === 0 || x === 0 || x === 14) && rng() < 0.6) t = 'tallgrass';
      else if (rng() < 0.06) t = 'flowers_a';
      if (ready(img) && idx[t] !== undefined) cx.drawImage(img, idx[t] * TILE, 0, TILE, TILE, x * TILE, y * TILE, TILE, TILE);
    }
    this.bg = c;
  },

  reset() {
    this.wooloos = [];
    this.fx = [];
    this.drag = null;
    this.banner = null;
    this.t = 0;
    this.endTimer = 0;
    const jamesIdx = new Set();
    while (jamesIdx.size < 3) jamesIdx.add(randInt(0, 11));
    for (let i = 0; i < 12; i++) {
      this.wooloos.push(this.makeWooloo(rand(70, 170), rand(45, 100), jamesIdx.has(i)));
    }
  },

  makeWooloo(x, y, james) {
    return {
      x, y, vx: rand(-0.6, 0.6), vy: rand(-0.4, 0.4), james, state: 'herd',
      flip: Math.random() < 0.5, away: 0, awayCd: randInt(30, 260), t: randInt(0, 30), st: 0,
      ox: rand(-44, 44), oy: rand(-22, 22),
    };
  },

  size() {
    const im = IMG.wl_0;
    return ready(im) ? [im.width, im.height] : [44, 34];
  },

  update() {
    this.t++;
    if (this.banner && --this.banner.t <= 0) this.banner = null;
    const confirm = Input.pressed('a') || Input.mouse.pressed;

    if (this.state === 'intro') {
      this.updateWooloos();
      if (confirm) { Input.consume(); Sound.sfx('select'); this.state = 'play'; }
      return;
    }
    if (this.state === 'gameover') {
      if (this.endTimer++ > 30 && confirm) { Input.consume(); Sound.sfx('select'); this.reset(); this.state = 'play'; Sound.playMusic(SONGS.wooloo); }
      return;
    }
    if (this.state === 'cleared') {
      this.updateFx();
      if (this.endTimer++ > 40 && confirm) {
        Input.consume(); Sound.sfx('select');
        Sound.stopMusic();
        this.state = 'done';
        Fade.start(() => OW.resume('woolooCleared'), { dur: 20 });
      }
      return;
    }
    if (this.state !== 'play') return;

    this.updateWooloos();
    this.updateFx();
    this.handleDrag();

    if (this.state === 'play' && this.wooloos.length === 0) {
      this.state = 'cleared'; this.endTimer = 0;
      Sound.stopMusic(); Sound.sfx('clear');
    }
  },

  updateWooloos() {
    const herd = this.wooloos.filter(w => w.state === 'herd');
    let cx = 120, cy = 72;
    if (herd.length) {
      cx = herd.reduce((a, w) => a + w.x, 0) / herd.length;
      cy = herd.reduce((a, w) => a + w.y, 0) / herd.length;
    }
    // a wandering herd target makes the whole flock roam the meadow
    const tx = 120 + 72 * Math.sin(this.t * 0.0105) + 20 * Math.sin(this.t * 0.037);
    const ty = 71 + 28 * Math.sin(this.t * 0.016 + 1.3);
    const [sw] = this.size();
    for (const w of this.wooloos) {
      w.t++;
      if (w.state === 'herd' || w.state === 'enter') {
        // turning away hides faces
        if (w.away > 0) { if (--w.away === 0) w.awayCd = randInt(80, 280); }
        else if (--w.awayCd <= 0) w.away = randInt(60, 180);
      }
      if (w.state === 'herd') {
        // each wooloo keeps a loose personal spot around the roaming herd target
        w.ox += rand(-0.4, 0.4); w.oy += rand(-0.25, 0.25);
        w.ox = clamp(w.ox, -46, 46); w.oy = clamp(w.oy, -24, 24);
        let ax = (tx + w.ox - w.x) * 0.003 + (cx - w.x) * 0.0008 + rand(-0.09, 0.09);
        let ay = (ty + w.oy - w.y) * 0.003 + (cy - w.y) * 0.0008 + rand(-0.07, 0.07);
        for (const o of this.wooloos) {
          if (o === w) continue;
          const dx = w.x - o.x, dy = w.y - o.y, d2 = dx * dx + dy * dy;
          if (d2 < 484 && d2 > 0.01) { const d = Math.sqrt(d2), k = (22 - d) / 22 * 0.09; ax += dx / d * k; ay += dy / d * k * 0.7; } // soft separation: they still overlap
        }
        if (Math.random() < 0.004) { w.vx += rand(-1.5, 1.5); w.vy += rand(-0.8, 0.8); } // sudden dash
        w.vx = (w.vx + ax) * 0.975; w.vy = (w.vy + ay) * 0.975;
        const sp = Math.hypot(w.vx, w.vy), max = 1.25;
        if (sp > max) { w.vx *= max / sp; w.vy *= max / sp; }
        w.x += w.vx; w.y += w.vy;
        if (w.x < WL_BOUNDS.x0) { w.x = WL_BOUNDS.x0; w.vx = Math.abs(w.vx); }
        if (w.x > WL_BOUNDS.x1) { w.x = WL_BOUNDS.x1; w.vx = -Math.abs(w.vx); }
        if (w.y < WL_BOUNDS.y0) { w.y = WL_BOUNDS.y0; w.vy = Math.abs(w.vy); }
        if (w.y > WL_BOUNDS.y1) { w.y = WL_BOUNDS.y1; w.vy = -Math.abs(w.vy); }
        if (Math.abs(w.vx) > 0.15) w.flip = w.vx < 0;
      } else if (w.state === 'leave') {
        w.x += w.vx; w.y += w.vy;
        if (w.t % 20 === 0) this.fx.push({ kind: 'heart', x: w.x, y: w.y - 22, t: 0 });
        if (w.x < -sw || w.x > W + sw) w.dead = true;
      } else if (w.state === 'flee') {
        w.st++;
        w.x += w.vx; w.y += w.vy;
        if (w.st > 26 || w.x < -sw || w.x > W + sw) {
          w.dead = true;
          this.poof(w.x, w.y);
        }
      } else if (w.state === 'enter') {
        w.x += w.vx; w.y += w.vy;
        if (w.x > WL_BOUNDS.x0 + 10 && w.x < WL_BOUNDS.x1 - 10) w.state = 'herd';
      } else if (w.state === 'faint') {
        w.st++;
        if (w.st > 90) { w.dead = true; this.gameOver(); }
      }
    }
    this.wooloos = this.wooloos.filter(w => !w.dead);
  },

  poof(x, y) {
    Sound.sfx('poof');
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      this.fx.push({ kind: 'puff', x, y, vx: Math.cos(a) * 1.2, vy: Math.sin(a) * 0.9, t: 0 });
    }
  },

  updateFx() {
    for (const f of this.fx) {
      f.t++;
      if (f.kind === 'heart') f.y -= 0.5;
      if (f.kind === 'puff') { f.x += f.vx; f.y += f.vy; f.vx *= 0.92; f.vy *= 0.92; }
    }
    this.fx = this.fx.filter(f => f.t < (f.kind === 'heart' ? 40 : f.kind === 'text' ? 50 : 24));
  },

  hitTest(mx, my) {
    const [sw, sh] = this.size();
    const list = this.wooloos.filter(w => w.state === 'herd' || w.state === 'enter').sort((a, b) => b.y - a.y);
    for (const w of list) {
      if (mx >= w.x - sw / 2 + 5 && mx <= w.x + sw / 2 - 5 && my >= w.y - sh / 2 + 4 && my <= w.y + sh / 2 - 2) return w;
    }
    return null;
  },

  handleDrag() {
    const m = Input.mouse;
    if (m.pressed && !this.drag) {
      const s = SLOTS.find(s => m.x >= s.x && m.x < s.x + s.w && m.y >= s.y && m.y < s.y + s.h);
      if (s) { this.drag = { item: s.item, icon: s.icon }; Sound.sfx('grab'); }
    }
    if (this.drag && (m.released || !m.down)) {
      const target = this.hitTest(m.x, m.y);
      const item = this.drag.item;
      this.drag = null;
      if (target) this.applyItem(item, target);
    }
  },

  applyItem(item, w) {
    w.away = 0;
    if (item === 'grass') {
      if (!w.james) {
        w.state = 'leave';
        const right = w.x > 120;
        w.vx = right ? 1.7 : -1.7; w.vy = rand(-0.2, 0.2); w.flip = !right;
        Sound.sfx('happy');
        this.fx.push({ kind: 'heart', x: w.x, y: w.y - 22, t: 0 });
      } else {
        // JAMES wooloo loves the grass... and calls his friends
        Sound.sfx('spawn');
        this.fx.push({ kind: 'heart', x: w.x, y: w.y - 22, t: 0 });
        for (let i = 0; i < 2; i++) {
          const left = Math.random() < 0.5;
          const n = this.makeWooloo(left ? -24 - i * 30 : W + 24 + i * 30, rand(45, 100), true);
          n.state = 'enter'; n.vx = left ? 1.4 : -1.4; n.vy = 0; n.flip = !left; n.away = 0; n.awayCd = randInt(120, 240);
          this.wooloos.push(n);
        }
        this.banner = { text: TEXT.woolooMore, t: 90 };
      }
    } else if (item === 'repel') {
      if (w.james) {
        w.state = 'flee'; w.st = 0;
        const right = w.x > 120;
        w.vx = right ? 3 : -3; w.vy = rand(-0.5, 0.5); w.flip = !right;
        this.fx.push({ kind: 'text', s: '!', x: w.x, y: w.y - 26, t: 0 });
        Sound.sfx('exclaim');
      } else {
        w.state = 'faint'; w.st = 0;
        Sound.sfx('faint');
      }
    }
  },

  gameOver() {
    this.state = 'gameover'; this.endTimer = 0; this.drag = null;
    Sound.stopMusic(); Sound.sfx('gameover');
  },

  /* ---------- draw ---------- */
  draw() {
    if (this.bg) ctx.drawImage(this.bg, 0, 0);
    const [sw, sh] = this.size();
    const list = this.wooloos.slice().sort((a, b) => a.y - b.y);
    for (const w of list) {
      let img;
      const fr = Math.floor(w.t / 8) % 2;
      if (w.state === 'faint') {
        if (w.st > 50 && Math.floor(w.st / 3) % 2) continue;
        img = IMG.wl_faint;
      } else if (w.away > 0 && (w.state === 'herd' || w.state === 'enter')) img = fr ? IMG.wl_a1 : IMG.wl_a0;
      else if (w.james) img = fr ? IMG.wl_j1 : IMG.wl_j0;
      else img = fr ? IMG.wl_1 : IMG.wl_0;
      const iw = ready(img) ? img.width : sw, ih = ready(img) ? img.height : sh;
      // little shadow
      ctx.fillStyle = 'rgba(24,56,24,0.25)';
      ctx.fillRect(Math.round(w.x - iw / 2 + 6), Math.round(w.y + ih / 2 - 3), iw - 12, 3);
      drawImg(img, w.x - iw / 2, w.y - ih / 2 - (w.state === 'flee' ? (w.st % 6 < 3 ? 2 : 0) : 0), w.flip);
    }
    for (const f of this.fx) {
      if (f.kind === 'heart') drawText('♥', f.x - 3, f.y, '#e04870');
      else if (f.kind === 'text') drawText(f.s, f.x - 2, f.y - f.t * 0.2, '#d04838');
      else if (f.kind === 'puff') {
        const r = 2 + f.t / 5;
        ctx.fillStyle = 'rgba(240,240,248,' + (1 - f.t / 24).toFixed(2) + ')';
        ctx.fillRect(Math.round(f.x - r), Math.round(f.y - r), Math.round(r * 2), Math.round(r * 2));
      }
    }

    // top counter
    ctx.fillStyle = 'rgba(24,24,40,0.55)';
    ctx.fillRect(0, 0, W, 12);
    drawText('WOOLOO LEFT: ' + this.wooloos.filter(w => w.state === 'herd' || w.state === 'enter').length, 4, 2, COLOR_WHITE);
    if (this.banner) {
      drawBox(30, 14, 180, 24);
      drawTextCentered(fmt(this.banner.text), 120, 22);
    }

    // HUD
    drawBox(HUD.x, HUD.y, HUD.w, HUD.h);
    for (const s of SLOTS) {
      const im = IMG[s.icon];
      drawImg(im, s.x + 6, s.y + 7);
      drawText(s.label, s.x + 24, s.y + 11);
    }
    if (this.drag) {
      const im = IMG[this.drag.icon];
      const iw = ready(im) ? im.width : 16, ih = ready(im) ? im.height : 16;
      drawImg(im, Input.mouse.x - iw / 2, Input.mouse.y - ih / 2);
    }

    if (this.state === 'intro') {
      const lh = 10, h = this.hintLines.length * lh + 34;
      const y0 = Math.max(4, Math.round((H - h) / 2) - 8);
      drawBox(12, y0, 216, h);
      this.hintLines.forEach((l, i) => drawText(l, 22, y0 + 10 + i * lh));
      if (Math.floor(Game.frame / 20) % 2 === 0) drawTextCentered('Click or press ENTER to start', 120, y0 + h - 18);
    } else if (this.state === 'gameover') {
      ctx.fillStyle = 'rgba(16,16,32,0.75)'; ctx.fillRect(0, 0, W, H);
      drawTextBigCentered('GAME OVER', 120, 40, '#f8f8f8', 2, '#d04838');
      const lines = wrapText(fmt(TEXT.woolooGameOver), 200);
      lines.forEach((l, i) => drawTextCentered(l, 120, 76 + i * 11, '#f8f8f8'));
      if (this.endTimer > 30 && Math.floor(Game.frame / 20) % 2 === 0) drawTextCentered(fmt(TEXT.woolooRetry), 120, 116, '#f8d870');
    } else if (this.state === 'cleared' || this.state === 'done') {
      drawBox(30, 50, 180, 44);
      drawTextCentered(fmt(TEXT.woolooCleared), 120, 62);
      if (this.endTimer > 40 && Math.floor(Game.frame / 20) % 2 === 0) drawTextCentered('Press ENTER', 120, 76);
    }
  },
};
