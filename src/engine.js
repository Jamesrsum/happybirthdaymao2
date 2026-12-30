/* Engine: canvas/scaling, input, asset loading, scene manager, transitions, helpers. */

const W = 240, H = 160;
const TILE = 16;
const COLOR_TEXT = '#181828';
const COLOR_WHITE = '#f8f8f8';

const DIR = { down: 0, up: 1, left: 2, right: 3 };
const DXY = [[0, 1], [0, -1], [-1, 0], [1, 0]];

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function fmt(s) {
  return String(s).replace(/\{P\}/g, NAMES.player).replace(/\{R\}/g, NAMES.rival);
}

/* ---------------- Canvas ---------------- */
const screenCanvas = document.getElementById('screen');
const screenCtx = screenCanvas.getContext('2d');
const buf = document.createElement('canvas');
buf.width = W; buf.height = H;
const ctx = buf.getContext('2d');
ctx.imageSmoothingEnabled = false;
let SCALE = 1;

function resize() {
  const s = Math.max(1, Math.floor(Math.min(window.innerWidth / W, window.innerHeight / H)));
  SCALE = s;
  screenCanvas.width = W * s;
  screenCanvas.height = H * s;
  screenCanvas.style.width = (W * s) + 'px';
  screenCanvas.style.height = (H * s) + 'px';
  screenCtx.imageSmoothingEnabled = false;
}
window.addEventListener('resize', resize);
resize();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d');
  cx.imageSmoothingEnabled = false;
  return [c, cx];
}

/* ---------------- Assets ---------------- */
const IMG = {};
const ASSET_LIST = {
  font: 'assets/ui/font.png',
  box: 'assets/ui/box.png',
  her: 'assets/chars/her.png',
  me: 'assets/chars/me.png',
  mudkip: 'assets/chars/mudkip.png',
  pidove: 'assets/chars/pidove.png',
  wooloo: 'assets/chars/wooloo.png',
  wooper: 'assets/chars/wooper.png',
  tiles: 'assets/tiles/tiles.png',
  tree: 'assets/tiles/tree.png',
  school: 'assets/tiles/school.png',
  b_me: 'assets/battle/me_front.png',
  b_her: 'assets/battle/her_back.png',
  b_pidove: 'assets/battle/pidove_front.png',
  b_mudkip: 'assets/battle/mudkip_back.png',
  wl_0: 'assets/wooloo/wooloo_0.png',
  wl_1: 'assets/wooloo/wooloo_1.png',
  wl_j0: 'assets/wooloo/james_0.png',
  wl_j1: 'assets/wooloo/james_1.png',
  wl_a0: 'assets/wooloo/away_0.png',
  wl_a1: 'assets/wooloo/away_1.png',
  wl_faint: 'assets/wooloo/wooloo_faint.png',
  it_grass: 'assets/items/grass.png',
  it_repel: 'assets/items/repel.png',
  it_letter: 'assets/items/letter.png',
  wp_c: 'assets/wooper/wooper_c.png',
  wp_l: 'assets/wooper/wooper_l.png',
  wp_r: 'assets/wooper/wooper_r.png',
  wp_sq: 'assets/wooper/wooper_sq.png',
  tambourine: 'assets/wooper/tambourine.png',
  note_don: 'assets/wooper/note_don.png',
  note_ka: 'assets/wooper/note_ka.png',
  lilypad: 'assets/wooper/lilypad.png',
  cake: 'assets/ending/cake.png',
};
const JSON_DATA = {};
const JSON_LIST = {
  font: 'assets/ui/font.json',
  tiles: 'assets/tiles/tiles.json',
};

function ready(img) { return img && img.complete && img.naturalWidth > 0; }

function loadAssets() {
  const ps = [];
  for (const k in ASSET_LIST) {
    ps.push(new Promise((res) => {
      const im = new Image();
      im.onload = () => res();
      im.onerror = () => { console.warn('Missing image', ASSET_LIST[k]); res(); };
      im.src = ASSET_LIST[k];
      IMG[k] = im;
    }));
  }
  for (const k in JSON_LIST) {
    ps.push(fetch(JSON_LIST[k]).then(r => r.json()).then(j => { JSON_DATA[k] = j; })
      .catch(e => console.warn('Missing json', JSON_LIST[k], e)));
  }
  return Promise.all(ps);
}

/* Draw an image (optionally flipped horizontally) at integer coords. */
function drawImg(img, x, y, flip) {
  if (!ready(img)) return;
  x = Math.round(x); y = Math.round(y);
  if (flip) {
    ctx.save();
    ctx.translate(x + img.width, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  } else {
    ctx.drawImage(img, x, y);
  }
}
function drawImgScaled(img, x, y, w, h) {
  if (!ready(img)) return;
  ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/* Character sheet frame: 4 cols (walk frames) x 4 rows (down, up, left, right). */
function drawCharFrame(img, dir, frame, x, y) {
  if (!ready(img)) return;
  const fw = Math.floor(img.width / 4), fh = Math.floor(img.height / 4);
  ctx.drawImage(img, (frame % 4) * fw, (dir % 4) * fh, fw, fh,
    Math.round(x + (TILE - fw) / 2), Math.round(y + TILE - fh), fw, fh);
}

/* ---------------- Input ---------------- */
const Input = {
  down: new Set(),
  pressedSet: new Set(),
  dirOrder: [],          // most recent held direction last
  mouse: { x: 0, y: 0, down: false, pressed: false, released: false, inside: false },
  anyPressed: false,

  ACTION_KEYS: {
    up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    a: ['KeyZ', 'Enter', 'Space', 'NumpadEnter'], b: ['KeyX', 'Backspace', 'Escape'],
    start: ['Enter', 'NumpadEnter'],
  },
  held(action) { return this.ACTION_KEYS[action].some(k => this.down.has(k)); },
  pressed(action) { return this.ACTION_KEYS[action].some(k => this.pressedSet.has(k)); },
  keyPressed(code) { return this.pressedSet.has(code); },
  consume() { this.pressedSet.clear(); this.mouse.pressed = false; this.mouse.released = false; },
  heldDir() {
    for (let i = this.dirOrder.length - 1; i >= 0; i--) {
      const d = this.dirOrder[i];
      if (this.held(d)) return d;
    }
    for (const d of ['up', 'down', 'left', 'right']) if (this.held(d)) return d;
    return null;
  },
  endFrame() { this.pressedSet.clear(); this.mouse.pressed = false; this.mouse.released = false; this.anyPressed = false; },
};

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace', 'Enter']);
window.addEventListener('keydown', (e) => {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  // The first key press only switches audio on (browsers block sound until then); without this,
  // pressing M to "get sound" would unlock AND mute in the same press.
  const audioWasOff = !Sound.ctx || Sound.ctx.state !== 'running';
  Sound.unlock();
  if (e.code === 'KeyM' && !e.repeat && !audioWasOff) { Sound.toggleMute(); }
  if (!e.repeat) {
    Input.pressedSet.add(e.code);
    Input.anyPressed = true;
    for (const d of ['up', 'down', 'left', 'right']) {
      if (Input.ACTION_KEYS[d].includes(e.code)) {
        Input.dirOrder = Input.dirOrder.filter(x => x !== d);
        Input.dirOrder.push(d);
      }
    }
  }
  Input.down.add(e.code);
});
window.addEventListener('keyup', (e) => { Input.down.delete(e.code); });
window.addEventListener('blur', () => { Input.down.clear(); Input.mouse.down = false; });

function mouseToGame(e) {
  const r = screenCanvas.getBoundingClientRect();
  Input.mouse.x = (e.clientX - r.left) / r.width * W;
  Input.mouse.y = (e.clientY - r.top) / r.height * H;
  Input.mouse.inside = Input.mouse.x >= 0 && Input.mouse.y >= 0 && Input.mouse.x < W && Input.mouse.y < H;
}
window.addEventListener('pointerdown', (e) => {
  Sound.unlock();
  mouseToGame(e);
  Input.mouse.down = true; Input.mouse.pressed = true; Input.anyPressed = true;
  if (e.target === screenCanvas) e.preventDefault();
});
window.addEventListener('pointermove', (e) => { mouseToGame(e); });
window.addEventListener('pointerup', (e) => { mouseToGame(e); Input.mouse.down = false; Input.mouse.released = true; });
window.addEventListener('pointercancel', () => { Input.mouse.down = false; Input.mouse.released = true; });
screenCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

/* ---------------- Scene manager ---------------- */
const Game = {
  scene: null,
  frame: 0,
  shakeX: 0, shakeY: 0,
  setScene(s, ...args) {
    this.scene = s;
    if (s.enter) s.enter(...args);
  },
};

/* ---------------- Transitions ---------------- */
// Fade: out to black, call mid(), then fade in.
const Fade = {
  active: false, t: 0, dur: 16, phase: 0, mid: null, done: null, color: '#000',
  start(mid, opts) {
    opts = opts || {};
    this.active = true; this.t = 0; this.phase = 0;
    this.dur = opts.dur || 16; this.mid = mid; this.done = opts.done || null;
    this.color = opts.color || '#000';
  },
  fadeIn(dur, color) {
    this.active = true; this.phase = 1; this.t = 0; this.dur = dur || 16;
    this.mid = null; this.done = null; this.color = color || '#000';
  },
  update() {
    if (!this.active) return;
    this.t++;
    if (this.phase === 0 && this.t >= this.dur) {
      this.phase = 1; this.t = 0;
      const m = this.mid; this.mid = null;
      if (m) m();
    } else if (this.phase === 1 && this.t >= this.dur) {
      this.active = false;
      const d = this.done; this.done = null;
      if (d) d();
    }
  },
  draw() {
    if (!this.active) return;
    let a = this.phase === 0 ? this.t / this.dur : 1 - this.t / this.dur;
    a = Math.round(clamp(a, 0, 1) * 4) / 4; // stepped, GB-like
    if (a <= 0) return;
    ctx.globalAlpha = a;
    ctx.fillStyle = this.color;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  },
};

// Gen-1-ish battle transition: flashes, then horizontal stripes wipe in.
const BattleWipe = {
  active: false, t: 0, mid: null,
  FLASH: 36, WIPE: 40,
  start(mid) { this.active = true; this.t = 0; this.mid = mid; Sound.sfx('encounter'); },
  update() {
    if (!this.active) return;
    this.t++;
    if (this.t === this.FLASH + this.WIPE + 6) {
      const m = this.mid; this.mid = null;
      this.active = false;
      if (m) m();
      Fade.fadeIn(14);
    }
  },
  draw() {
    if (!this.active) return;
    const t = this.t;
    if (t < this.FLASH) {
      const k = Math.floor(t / 3) % 4;
      if (k === 1) { ctx.fillStyle = '#f8f8f8'; ctx.globalAlpha = 0.85; ctx.fillRect(0, 0, W, H); }
      if (k === 3) { ctx.fillStyle = '#181828'; ctx.globalAlpha = 0.75; ctx.fillRect(0, 0, W, H); }
      ctx.globalAlpha = 1;
    } else {
      const p = clamp((t - this.FLASH) / this.WIPE, 0, 1);
      ctx.fillStyle = '#000';
      const bands = 8, bh = H / bands;
      for (let i = 0; i < bands; i++) {
        const w = Math.ceil(W * p);
        if (i % 2 === 0) ctx.fillRect(0, i * bh, w, bh);
        else ctx.fillRect(W - w, i * bh, w, bh);
      }
    }
  },
};

/* ---------------- Coroutine helpers (generator-based scripts) ---------------- */
function* waitFrames(n) { for (let i = 0; i < n; i++) yield; }
function* waitUntil(fn) { while (!fn()) yield; }
function* parallel(...gens) {
  let live = gens.slice();
  while (live.length) {
    live = live.filter(g => !g.next().done);
    if (live.length) yield;
  }
}
function* say(messages, opts) {
  Dialog.open(messages, opts);
  while (Dialog.active) yield;
}

/* ---------------- Main loop ---------------- */
let lastTime = 0, acc = 0;
const STEP = 1000 / 60;
function loop(ts) {
  if (!lastTime) lastTime = ts;
  acc += Math.min(ts - lastTime, 250);
  lastTime = ts;
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    update();
    acc -= STEP; steps++;
  }
  if (steps === 5) acc = 0;
  render();
  requestAnimationFrame(loop);
}

function update() {
  Game.frame++;
  if (BattleWipe.active) { BattleWipe.update(); Input.endFrame(); return; }
  if (Fade.active && Fade.phase === 0) { Fade.update(); Input.endFrame(); return; }
  if (Fade.active) Fade.update();
  if (Game.scene && Game.scene.update) Game.scene.update();
  Input.endFrame();
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = COLOR_WHITE;
  ctx.fillRect(0, 0, W, H);
  if (Game.scene && Game.scene.draw) Game.scene.draw();
  BattleWipe.draw();
  Fade.draw();
  if (Sound.muted) { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(W - 34, 0, 34, 11); drawText('MUTE', W - 31, 2, '#f8f8f8'); }
  screenCtx.imageSmoothingEnabled = false;
  screenCtx.fillStyle = '#000';
  screenCtx.fillRect(0, 0, screenCanvas.width, screenCanvas.height);
  const sx = Math.round(Game.shakeX), sy = Math.round(Game.shakeY);
  screenCtx.drawImage(buf, sx * SCALE, sy * SCALE, W * SCALE, H * SCALE);
}
