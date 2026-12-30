/* Overworld: map building, grid movement, followers, NPCs, triggers & cutscene scripts. */

const MAP_W = 36, MAP_H = 80;

// Path segments [x0, y0, x1, y1] inclusive (tile coords). The route winds S-shaped downward.
const PATH_RECTS = [
  [5, 8, 6, 13],    // A: school driveway down to the main route
  [5, 12, 26, 13],  // B: east
  [25, 12, 26, 35], // C: south (JAMES lives here)
  [8, 34, 26, 35],  // D: west
  [8, 34, 9, 55],   // E: south (WOOLOO herd)
  [8, 54, 26, 55],  // F: east past the pond
  [25, 54, 26, 65], // G: south into the clearing
  [29, 67, 35, 68], // H: side path from the clearing to the east edge (JAMES enters here)
];
const SCHOOL_T = { x: 2, y: 2, w: 10, h: 6 }; // school footprint in tiles (w/h refreshed from the image at build time;
                                              // the bottom edge stays on row y+h-1 = 7 so the driveway lines up)
const POND = { x0: 12, y0: 58, x1: 21, y1: 63 };
const CLEARING = { cx: 25.5, cy: 70.5, rx: 7.5, ry: 6.5 };
const CAKE_T = { x: 24, y: 69 };          // cake.png top-left tile (3x3 tiles)
const JAMES_START = { x: 35, y: 22 };   // hidden in the forest east of the path (off-screen)
const JAMES_GAP = { y0: 22, y1: 23, x0: 27, x1: 35 }; // gap in the trees he runs out through
const JAMES_TRIGGER_ROW = 22;
const HERD_ROW = 42;
const POND_TRIGGER_X = 16;
const ENDING_TRIGGER_ROW = 65;

const SIGNS = [
  { x: 8, y: 9, text: 'signStart' },
  { x: 27, y: 16, text: 'signMid' },
  { x: 13, y: 57, text: 'signPond' },
  { x: 28, y: 60, text: 'signLate' },
];
const PROPS = [
  { x: 20, y: 10, t: 'bush' }, { x: 21, y: 10, t: 'bush' }, { x: 14, y: 15, t: 'rock' },
  { x: 16, y: 32, t: 'rock' }, { x: 6, y: 38, t: 'bush' }, { x: 11, y: 47, t: 'rock' },
  { x: 3, y: 15, t: 'fence' }, { x: 4, y: 15, t: 'fence' }, { x: 22, y: 52, t: 'bush' },
  { x: 19, y: 37, t: 'rock' },
];

// tiny seeded RNG so the map is the same every time
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- Map building ---------------- */
const MapData = {
  ground: null, over: null, solid: null, kind: null,
  trees: [], lilypads: [], tileIndex: {},

  build() {
    const names = JSON_DATA.tiles || [];
    names.forEach((n, i) => { this.tileIndex[n] = i; });
    const rng = mulberry32(20241);
    const grid = (v) => Array.from({ length: MAP_H }, () => new Array(MAP_W).fill(v));
    this.ground = grid('grass');
    this.over = grid(null);
    this.solid = grid(false);
    this.kind = grid(null);
    this.trees = []; this.lilypads = [];

    const isPath = grid(false), open = grid(false);
    for (const [x0, y0, x1, y1] of PATH_RECTS) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) isPath[y][x] = true;
    }
    // corridor: within 2 tiles of a path
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      if (!isPath[y][x]) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy >= 0 && yy < MAP_H && xx >= 0 && xx < MAP_W) open[yy][xx] = true;
      }
    }
    const inClearing = (x, y) => {
      const a = (x + 0.5 - CLEARING.cx) / CLEARING.rx, b = (y + 0.5 - CLEARING.cy) / CLEARING.ry;
      return a * a + b * b <= 1;
    };
    if (ready(IMG.school)) {
      const bottom = SCHOOL_T.y + SCHOOL_T.h;           // keep the bottom edge fixed
      SCHOOL_T.w = Math.max(5, Math.ceil(IMG.school.width / TILE));
      SCHOOL_T.h = Math.max(1, Math.ceil(IMG.school.height / TILE));
      SCHOOL_T.y = bottom - SCHOOL_T.h;
    }
    const sy0 = Math.max(0, SCHOOL_T.y);
    const inSchool = (x, y) => x >= SCHOOL_T.x && x < SCHOOL_T.x + SCHOOL_T.w && y >= sy0 && y < SCHOOL_T.y + SCHOOL_T.h;
    const inPond = (x, y) => x >= POND.x0 && x <= POND.x1 && y >= POND.y0 && y <= POND.y1;
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      if (inClearing(x, y)) open[y][x] = true;
      if (inSchool(x, y) || inPond(x, y)) open[y][x] = true; // not tree-able
    }
    // a narrow gap through the forest east of the path, where JAMES comes running out
    for (let y = JAMES_GAP.y0; y <= JAMES_GAP.y1; y++) for (let x = JAMES_GAP.x0; x <= JAMES_GAP.x1; x++) open[y][x] = true;

    // base grass variation
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      if (rng() < 0.22) this.ground[y][x] = 'grass2';
    }

    // trees on a 2x2 grid wherever a whole block is outside the open area
    for (let y = 0; y + 1 < MAP_H; y += 2) for (let x = 0; x + 1 < MAP_W; x += 2) {
      if (open[y][x] || open[y][x + 1] || open[y + 1][x] || open[y + 1][x + 1]) continue;
      this.trees.push({ x, y });
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        this.solid[y + dy][x + dx] = true; this.kind[y + dy][x + dx] = 'tree';
      }
    }

    // path tiles with grass lips
    const P = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && isPath[y][x];
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      if (!isPath[y][x]) continue;
      let t = 'path';
      if (!P(x, y - 1) && y > 0) t = 'path_n';
      else if (!P(x, y + 1) && y < MAP_H - 1) t = 'path_s';
      else if (!P(x - 1, y) && x > 0) t = 'path_w';
      else if (!P(x + 1, y) && x < MAP_W - 1) t = 'path_e';
      this.ground[y][x] = t;
    }
    // the driveway joins the school forecourt: plain path at its top
    this.ground[8][5] = 'path'; this.ground[8][6] = 'path';

    // school (solid except the two driveway tiles on its bottom row)
    for (let y = sy0; y < SCHOOL_T.y + SCHOOL_T.h; y++) for (let x = SCHOOL_T.x; x < SCHOOL_T.x + SCHOOL_T.w; x++) {
      this.solid[y][x] = true; this.kind[y][x] = 'school';
    }
    for (const dx of [3, 4]) {
      const x = SCHOOL_T.x + dx, y = SCHOOL_T.y + SCHOOL_T.h - 1;
      this.solid[y][x] = false; this.kind[y][x] = 'driveway';
    }

    // pond
    for (let y = POND.y0; y <= POND.y1; y++) for (let x = POND.x0; x <= POND.x1; x++) {
      let t = 'water';
      if (y === POND.y0) t = 'shore_n';
      else if (y === POND.y1) t = 'shore_s';
      else if (x === POND.x0) t = 'shore_w';
      else if (x === POND.x1) t = 'shore_e';
      this.ground[y][x] = t;
      this.solid[y][x] = true; this.kind[y][x] = 'water';
    }
    for (const [x, y] of [[14, 60], [18, 59], [19, 61], [15, 62], [17, 61]]) this.lilypads.push({ x, y });

    // decorations: tall grass patches and flowers in open, walkable, non-path tiles
    const decoOK = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && open[y][x] && !isPath[y][x] &&
      !this.solid[y][x] && !inSchool(x, y) && !inPond(x, y) && this.kind[y][x] === null;
    for (let i = 0; i < 46; i++) {
      const x = Math.floor(rng() * MAP_W), y = Math.floor(rng() * MAP_H);
      if (!decoOK(x, y) || inClearing(x, y)) continue;
      const w = 2 + Math.floor(rng() * 2), h = 1 + Math.floor(rng() * 2);
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
        if (decoOK(x + dx, y + dy) && !inClearing(x + dx, y + dy)) this.ground[y + dy][x + dx] = 'tallgrass';
      }
    }
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      if (decoOK(x, y) && this.ground[y][x].startsWith('grass') && rng() < (inClearing(x, y) ? 0.16 : 0.06)) {
        this.ground[y][x] = 'flowers';
      }
    }

    // undergrowth in the forest gap (he bursts out of it)
    for (let y = JAMES_GAP.y0; y <= JAMES_GAP.y1; y++) for (let x = 30; x <= JAMES_GAP.x1; x++) {
      if (!this.solid[y][x]) this.ground[y][x] = 'tallgrass';
    }

    // props + signs
    for (const p of PROPS) this.setProp(p.x, p.y, p.t);
    for (const s of SIGNS) { this.setProp(s.x, s.y, 'sign'); this.kind[s.y][s.x] = 'sign'; }

    // cake (3x3 tiles, solid)
    for (let y = CAKE_T.y; y < CAKE_T.y + 3; y++) for (let x = CAKE_T.x; x < CAKE_T.x + 3; x++) {
      this.solid[y][x] = true; this.kind[y][x] = 'cake';
      if (this.ground[y][x] === 'flowers' || this.ground[y][x] === 'tallgrass') this.ground[y][x] = 'grass';
    }
  },
  setProp(x, y, t) {
    if (this.ground[y][x] === 'tallgrass' || this.ground[y][x] === 'flowers') this.ground[y][x] = 'grass';
    this.over[y][x] = t; this.solid[y][x] = true; this.kind[y][x] = t;
  },
  inBounds(x, y) { return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H; },
  isSolid(x, y) { return !this.inBounds(x, y) || this.solid[y][x]; },
};

function drawTile(name, x, y) {
  const img = IMG.tiles;
  if (!ready(img)) return;
  if (name === 'water') name = (Math.floor(Game.frame / 32) % 2) ? 'water_b' : 'water_a';
  else if (name === 'flowers') name = (Math.floor(Game.frame / 40) % 2) ? 'flowers_b' : 'flowers_a';
  const i = MapData.tileIndex[name];
  if (i === undefined) return;
  ctx.drawImage(img, i * TILE, 0, TILE, TILE, x, y, TILE, TILE);
}

/* ---------------- Actors ---------------- */
function makeActor(sheet, x, y, dir) {
  return {
    sheet, x, y, px: x * TILE, py: y * TILE, dir: dir || 0,
    moving: false, fx: x, fy: y, t: 0, dur: 8, steps: 0,
    visible: true, solid: false, clipBottom: 0,
  };
}
function actorStartMove(a, tx, ty, dur) {
  const dx = tx - a.x, dy = ty - a.y;
  if (dx || dy) {
    if (Math.abs(dx) >= Math.abs(dy)) a.dir = dx > 0 ? DIR.right : DIR.left;
    else a.dir = dy > 0 ? DIR.down : DIR.up;
  }
  a.fx = a.x; a.fy = a.y; a.x = tx; a.y = ty;
  a.t = 0; a.dur = dur || 8; a.moving = true;
}
function actorUpdate(a) {
  if (!a.moving) { a.px = a.x * TILE; a.py = a.y * TILE; return false; }
  a.t++;
  const k = Math.min(1, a.t / a.dur);
  a.px = lerp(a.fx * TILE, a.x * TILE, k);
  a.py = lerp(a.fy * TILE, a.y * TILE, k);
  if (a.t >= a.dur) { a.moving = false; a.steps++; a.px = a.x * TILE; a.py = a.y * TILE; return true; }
  return false;
}
function actorFrame(a) {
  if (!a.moving) return 0;
  const first = a.t < a.dur / 2;
  if (a.steps % 2 === 0) return first ? 1 : 0;
  return first ? 3 : 2;
}
function actorDraw(a, camX, camY) {
  if (!a.visible) return;
  const img = IMG[a.sheet];
  const x = Math.round(a.px - camX), y = Math.round(a.py - camY) - 2;
  if (a.clipBottom) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 8, y - 32, TILE + 16, TILE + 32 - a.clipBottom); ctx.clip();
    drawCharFrame(img, a.dir, actorFrame(a), x, y);
    ctx.restore();
  } else {
    drawCharFrame(img, a.dir, actorFrame(a), x, y);
  }
}

/* ---------------- Story state ---------------- */
const Story = {
  flags: {},
  reset() { this.flags = {}; },
};

/* ---------------- Overworld scene ---------------- */
const OW = {
  player: null, followers: [], james: null, herd: [], swimmers: [], items: [],
  script: null, camX: 0, camY: 0, camFocus: null, camPan: null,
  walking: false, turnWait: 0, bumpCool: 0, exclaim: null, ending: false,
  music: 'overworld', hearts: [],

  init(stage) {
    if (!MapData.ground) MapData.build();
    Story.reset();
    this.script = null; this.items = []; this.herd = []; this.followers = [];
    this.camFocus = null; this.camPan = null; this.exclaim = null; this.ending = false; this.hearts = [];
    this.walking = false; this.turnWait = 0; this.music = 'overworld';
    this.player = makeActor('her', 5, 8, DIR.down);
    this.james = makeActor('me', JAMES_START.x, JAMES_START.y, DIR.left);
    this.james.solid = false; this.james.visible = false;     // revealed when he runs out of the forest
    // herd of WOOLOO blocking the path
    for (let x = 0; x < MAP_W; x++) {
      if (!MapData.isSolid(x, HERD_ROW)) {
        const w = makeActor('wooloo', x, HERD_ROW, randInt(0, 3));
        w.solid = true; w.idle = randInt(30, 120); w.isHerd = true;
        this.herd.push(w);
      }
    }
    // WOOPER swimming in the pond
    this.swimmers = [];
    for (const [x, y] of [[14, 61], [17, 60], [20, 62]]) {
      const s = makeActor('wooper', x, y, DIR.down);
      s.clipBottom = 5; s.idle = randInt(20, 80);
      this.swimmers.push(s);
    }

    const setChain = (px, py, dir, list) => {
      this.player.x = px; this.player.y = py; this.player.dir = dir;
      this.followers = list.map(([name, x, y]) => makeActor(name, x, y, dir));
    };
    const F = Story.flags;
    stage = stage || 'start';
    if (stage === 'start') {
      setChain(5, 8, DIR.down, [['mudkip', 5, 7]]);
    } else if (stage === 'battle') {
      F.jamesTriggered = true;
      setChain(25, JAMES_TRIGGER_ROW, DIR.right, [['mudkip', 25, JAMES_TRIGGER_ROW - 1]]);
      this.james.x = 26; this.james.y = JAMES_TRIGGER_ROW; this.james.dir = DIR.left;
      this.james.visible = true; this.james.solid = true;
    } else {
      F.jamesTriggered = F.battleWon = F.letter1 = true;
      this.james.visible = false; this.james.solid = false;
      if (stage === 'wooloo') {
        setChain(8, HERD_ROW - 1, DIR.down, [['mudkip', 8, HERD_ROW - 2], ['pidove', 8, HERD_ROW - 3]]);
      } else {
        F.woolooCleared = F.letter2 = true;
        this.herd = [];
        if (stage === 'rhythm') {
          setChain(POND_TRIGGER_X, 55, DIR.down, [['mudkip', 15, 55], ['pidove', 14, 55], ['wooloo', 13, 55]]);
          F.pondTriggered = true;
        } else if (stage === 'ending') {
          F.rhythmDone = true;
          setChain(25, 61, DIR.down, [['mudkip', 25, 60], ['pidove', 25, 59], ['wooloo', 25, 58], ['wooper', 25, 57]]);
        }
      }
    }
    for (const a of [this.player, this.james, ...this.followers]) { a.px = a.x * TILE; a.py = a.y * TILE; }
    this.updateCamera(true);
  },

  enter() {
    Sound.playMusic(SONGS[this.music] || SONGS.overworld);
  },

  chain() { return [this.player, ...this.followers]; },

  /* Dynamic + static collision for the player / NPC steps. */
  blocked(x, y, self) {
    if (MapData.isSolid(x, y)) return true;
    if (this.james && this.james.solid && this.james.visible && this.james !== self && this.james.x === x && this.james.y === y) return true;
    for (const w of this.herd) if (w.x === x && w.y === y) return true;
    for (const it of this.items) if (it.x === x && it.y === y) return true;
    return false;
  },

  /* Move the player one tile and pull the follower chain along. */
  playerStep(dir, dur) {
    const p = this.player;
    const [dx, dy] = DXY[dir];
    const prev = this.chain().map(a => [a.x, a.y]);
    actorStartMove(p, p.x + dx, p.y + dy, dur || 8);
    p.dir = dir;
    this.followers.forEach((f, i) => {
      const [tx, ty] = prev[i];
      if (tx !== f.x || ty !== f.y) actorStartMove(f, tx, ty, dur || 8);
    });
  },

  addFollower(name) {
    const tail = this.chain()[this.chain().length - 1];
    const f = makeActor(name, tail.x, tail.y, tail.dir);
    this.followers.push(f);
    Sound.sfx('join');
  },

  facingTile() {
    const p = this.player, [dx, dy] = DXY[p.dir];
    return [p.x + dx, p.y + dy];
  },

  /* ---------------- update ---------------- */
  update() {
    if (Dialog.active) Dialog.update();
    else if (LetterView.active) LetterView.update();

    // actors
    const arrived = actorUpdate(this.player);
    for (const f of this.followers) actorUpdate(f);
    actorUpdate(this.james);
    this.updateHerd();
    this.updateSwimmers();
    if (this.bumpCool > 0) this.bumpCool--;
    if (this.exclaim) { this.exclaim.t++; }
    for (const h of this.hearts) { h.y -= 0.4; h.t++; }
    this.hearts = this.hearts.filter(h => h.t < 90);

    if (arrived && !this.script) this.checkTriggers();

    if (this.script) {
      const r = this.script.next();
      if (r.done) this.script = null;
    } else if (!Dialog.active && !LetterView.active) {
      this.handleInput();
    }
    this.updateCamera(false);
  },

  run(gen) { this.script = gen; this.walking = false; },

  handleInput() {
    const p = this.player;
    if (p.moving) return;
    if (Input.pressed('a')) { Input.consume(); this.interact(); return; }
    const d = Input.heldDir();
    if (!d) { this.walking = false; this.turnWait = 0; return; }
    const di = DIR[d];
    if (di !== p.dir) {
      p.dir = di;
      if (!this.walking) { this.turnWait = 5; return; }
    }
    if (this.turnWait > 0) { this.turnWait--; return; }
    const [dx, dy] = DXY[di];
    const nx = p.x + dx, ny = p.y + dy;
    if (this.blocked(nx, ny, p)) {
      this.walking = false;
      if (this.herd.some(w => w.x === nx && w.y === ny)) { this.run(this.herdScript()); return; }
      if (this.bumpCool <= 0) { Sound.sfx('bump'); this.bumpCool = 18; }
      return;
    }
    this.playerStep(di);
    this.walking = true;
  },

  interact() {
    const [x, y] = this.facingTile();
    const item = this.items.find(it => it.x === x && it.y === y);
    if (item) { this.run(this.pickupScript(item)); return; }
    if (this.herd.some(w => w.x === x && w.y === y)) { this.run(this.herdScript()); return; }
    if (!MapData.inBounds(x, y)) return;
    const k = MapData.kind[y][x];
    if (k === 'sign') {
      const s = SIGNS.find(s => s.x === x && s.y === y);
      if (s) this.run(say(TEXT[s.text]));
    } else if (k === 'water') {
      if (Story.flags.woolooCleared && !Story.flags.rhythmDone) this.run(this.pondScript());
      else if (Story.flags.rhythmDone) this.run(say(['The WOOPER are still dancing happily.']));
      else this.run(say(['The water is calm.']));
    } else if (k === 'cake') {
      this.run(say(['A delicious-looking cake!']));
    } else if (k === 'school') {
      this.run(say(["School's closed for the day."]));
    }
  },

  checkTriggers() {
    const p = this.player, F = Story.flags;
    if (!F.jamesTriggered && p.y === JAMES_TRIGGER_ROW) {
      F.jamesTriggered = true;
      this.run(this.jamesScript());
    } else if (F.woolooCleared && !F.pondTriggered && p.x === POND_TRIGGER_X && p.y >= 48 && p.y <= 60) {
      F.pondTriggered = true;
      this.run(this.pondScript());
    } else if (F.rhythmDone && !F.ending && p.y >= ENDING_TRIGGER_ROW) {
      F.ending = true;
      this.run(endingScript(this));
    }
  },

  updateHerd() {
    for (const w of this.herd) {
      if (--w.idle <= 0) {
        w.idle = randInt(40, 140);
        w.dir = randInt(0, 3);
      }
    }
  },
  updateSwimmers() {
    for (const s of this.swimmers) {
      actorUpdate(s);
      if (s.moving) continue;
      if (--s.idle > 0) continue;
      s.idle = randInt(20, 90);
      const d = randInt(0, 3), [dx, dy] = DXY[d];
      const nx = s.x + dx, ny = s.y + dy;
      const inside = nx > POND.x0 && nx < POND.x1 && ny > POND.y0 && ny < POND.y1;
      if (inside && !this.swimmers.some(o => o !== s && o.x === nx && o.y === ny)) actorStartMove(s, nx, ny, 16);
      else s.dir = d;
    }
  },

  updateCamera(snap) {
    let fx, fy;
    if (this.camFocus) { fx = this.camFocus.x; fy = this.camFocus.y; }
    else { fx = this.player.px + 8; fy = this.player.py + 8; }
    let tx = clamp(Math.round(fx - W / 2), 0, MAP_W * TILE - W);
    let ty = clamp(Math.round(fy - H / 2), 0, MAP_H * TILE - H);
    if (snap || !this.camFocus) { this.camX = tx; this.camY = ty; }
    else {
      // smooth pan for cutscenes
      const step = 2;
      this.camX += clamp(tx - this.camX, -step, step);
      this.camY += clamp(ty - this.camY, -step, step);
    }
  },
  cameraSettled() {
    const fx = this.camFocus ? this.camFocus.x : this.player.px + 8;
    const fy = this.camFocus ? this.camFocus.y : this.player.py + 8;
    const tx = clamp(Math.round(fx - W / 2), 0, MAP_W * TILE - W);
    const ty = clamp(Math.round(fy - H / 2), 0, MAP_H * TILE - H);
    return this.camX === tx && this.camY === ty;
  },

  /* ---------------- pathfinding (static map + optional blockers) ---------------- */
  bfs(sx, sy, tx, ty, extraBlocked) {
    if (sx === tx && sy === ty) return [];
    const key = (x, y) => y * MAP_W + x;
    const prev = new Map(); prev.set(key(sx, sy), null);
    const q = [[sx, sy]];
    while (q.length) {
      const [x, y] = q.shift();
      for (let d = 0; d < 4; d++) {
        const nx = x + DXY[d][0], ny = y + DXY[d][1];
        const k = key(nx, ny);
        if (prev.has(k) || MapData.isSolid(nx, ny)) continue;
        if (extraBlocked && extraBlocked(nx, ny) && !(nx === tx && ny === ty)) continue;
        prev.set(k, [x, y, d]);
        if (nx === tx && ny === ty) {
          const dirs = [];
          let cur = k;
          while (prev.get(cur)) { const [px, py, pd] = prev.get(cur); dirs.unshift(pd); cur = key(px, py); }
          return dirs;
        }
        q.push([nx, ny]);
      }
    }
    return null;
  },

  /* ---------------- script helpers (generators) ---------------- */
  * stepActor(a, dir, dur) {
    const [dx, dy] = DXY[dir];
    actorStartMove(a, a.x + dx, a.y + dy, dur || 8);
    a.dir = dir;
    while (a.moving) yield;
  },
  * walkPath(a, dirs, dur) {
    if (!dirs) return;
    for (const d of dirs) yield* this.stepActor(a, d, dur);
  },
  * walkTo(a, tx, ty, dur, extraBlocked) {
    const dirs = this.bfs(a.x, a.y, tx, ty, extraBlocked);
    if (!dirs) { a.x = tx; a.y = ty; a.px = tx * TILE; a.py = ty * TILE; return; }
    yield* this.walkPath(a, dirs, dur);
  },
  * playerWalk(dirs) {
    for (const d of dirs) {
      this.playerStep(d);
      while (this.player.moving) yield;
    }
  },
  * showExclaim(actor) {
    this.exclaim = { actor, t: 0 };
    Sound.sfx('exclaim');
    yield* waitFrames(40);
    this.exclaim = null;
  },

  /* ---------------- story scripts ---------------- */
  * jamesScript() {
    const p = this.player, j = this.james;
    yield* waitFrames(6);
    // a rustle in the trees to the east -- MAO turns to look
    Sound.sfx('bump');
    yield* waitFrames(14);
    p.dir = DIR.right;
    yield* waitFrames(16);
    // JAMES bursts out of the forest and runs up beside her
    const tx = p.x + 1, ty = p.y;
    j.x = JAMES_START.x; j.y = ty; j.px = j.x * TILE; j.py = j.y * TILE;
    j.dir = DIR.left; j.visible = true; j.solid = false;
    while (j.x > tx) yield* this.stepActor(j, DIR.left, 4);   // running: twice walking speed
    j.solid = true;
    j.dir = DIR.left; p.dir = DIR.right;
    yield* this.showExclaim(j);
    yield* waitFrames(6);
    yield* say(TEXT.jamesBefore);
    Sound.stopMusic();
    BattleWipe.start(() => Game.setScene(Battle));
    yield* waitFrames(2);
  },

  * postBattleScript() {
    const p = this.player, j = this.james;
    j.dir = faceToward(j, p); p.dir = faceToward(p, j);
    yield* waitFrames(20);
    yield* say(TEXT.jamesAfter);
    // the letter is "dropped" where JAMES stands
    const lx = j.x, ly = j.y;
    yield* say(TEXT.jamesLeave);
    j.solid = false;
    // JAMES runs back into the forest the way he came
    const goal = [JAMES_START.x, j.y];
    const dirs = this.bfs(j.x, j.y, goal[0], goal[1], (x, y) => this.chain().some(a => a.x === x && a.y === y));
    this.items.push({ x: lx, y: ly, id: 'letter1', hidden: true });
    if (dirs) {
      for (const d of dirs) {
        yield* this.stepActor(j, d, 5);
        const it = this.items.find(i => i.id === 'letter1');
        if (it) it.hidden = false;
        if (!this.onScreen(j)) break;
      }
    }
    j.visible = false;
    const it = this.items.find(i => i.id === 'letter1');
    if (it) it.hidden = false;
    p.dir = faceToward(p, { x: lx, y: ly });
  },

  * pickupScript(item) {
    this.items = this.items.filter(i => i !== item);
    Sound.sfx('item');
    yield* say([TEXT.foundLetter]);
    LetterView.open(item.id === 'letter1' ? TEXT.LETTER_1 : TEXT.LETTER_2);
    while (LetterView.active) yield;
    if (item.id === 'letter1') {
      Story.flags.letter1 = true;
      this.addFollower('pidove');
      yield* say([TEXT.pidoveJoin]);
    } else {
      Story.flags.letter2 = true;
      this.addFollower('wooloo');
      yield* say([TEXT.woolooJoin]);
    }
  },

  * herdScript() {
    yield* say(TEXT.woolooBlock);
    Sound.stopMusic();
    Fade.start(() => Game.setScene(WoolooGame));
    yield* waitFrames(2);
  },

  * postWoolooScript() {
    const p = this.player;
    Story.flags.woolooCleared = true;
    this.herd = [];
    // a letter is left where the herd was, right in front of MAO if possible
    let lx = p.x, ly = HERD_ROW;
    if (MapData.isSolid(lx, ly)) lx = 8;
    this.items.push({ x: lx, y: ly, id: 'letter2' });
    yield* waitFrames(20);
    yield* say([TEXT.woolooCleared, 'Something was left behind on the path...']);
  },

  * pondScript() {
    Story.flags.pondTriggered = true;
    const p = this.player;
    p.dir = DIR.down;
    yield* waitFrames(10);
    yield* say(TEXT.pondArrive);
    Sound.stopMusic();
    Fade.start(() => Game.setScene(RhythmGame));
    yield* waitFrames(2);
  },

  * postRhythmScript() {
    Story.flags.rhythmDone = true;
    yield* waitFrames(20);
    this.addFollower('wooper');
    yield* say([TEXT.wooperJoin]);
  },

  /* Called by other scenes when they hand control back. */
  resume(event) {
    Game.setScene(this);
    if (event === 'battleWon') { Story.flags.battleWon = true; this.run(this.postBattleScript()); }
    else if (event === 'woolooCleared') this.run(this.postWoolooScript());
    else if (event === 'rhythmDone') this.run(this.postRhythmScript());
  },

  onScreen(a) {
    return a.px + 16 > this.camX && a.px < this.camX + W && a.py + 16 > this.camY && a.py < this.camY + H;
  },

  /* ---------------- draw ---------------- */
  draw() {
    const cx = this.camX, cy = this.camY;
    const tx0 = Math.max(0, Math.floor(cx / TILE)), ty0 = Math.max(0, Math.floor(cy / TILE));
    const tx1 = Math.min(MAP_W - 1, Math.floor((cx + W) / TILE)), ty1 = Math.min(MAP_H - 1, Math.floor((cy + H) / TILE));
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const sx = x * TILE - cx, sy = y * TILE - cy;
      drawTile(MapData.ground[y][x], sx, sy);
      const o = MapData.over[y][x];
      if (o) drawTile(o, sx, sy);
    }
    for (const l of MapData.lilypads) drawImg(IMG.lilypad, l.x * TILE - cx + (TILE - (IMG.lilypad.width || 16)) / 2, l.y * TILE - cy + (TILE - (IMG.lilypad.height || 16)) / 2);
    // school
    if (ready(IMG.school)) drawImg(IMG.school, SCHOOL_T.x * TILE - cx, (SCHOOL_T.y + SCHOOL_T.h) * TILE - IMG.school.height - cy);
    // trees (anchored bottom-center on their 2x2 block)
    const ti = IMG.tree;
    for (const t of MapData.trees) {
      if (t.x * TILE - cx > W || t.y * TILE - cy > H || (t.x + 2) * TILE - cx < 0 || (t.y + 2) * TILE - cy < -16) continue;
      const tw = ti.width || 32, th = ti.height || 32;
      drawImg(ti, t.x * TILE - cx + (32 - tw) / 2, t.y * TILE - cy + 32 - th);
    }
    // cake
    const ck = IMG.cake;
    drawImg(ck, CAKE_T.x * TILE - cx + (48 - (ck.width || 48)) / 2, CAKE_T.y * TILE - cy + 48 - (ck.height || 48));
    // items on the ground
    for (const it of this.items) {
      if (it.hidden) continue;
      const li = IMG.it_letter;
      const bob = Math.floor(Game.frame / 30) % 2;
      drawImg(li, it.x * TILE - cx + (TILE - (li.width || 16)) / 2, it.y * TILE - cy + (TILE - (li.height || 16)) / 2 - bob);
    }
    // actors sorted by y
    for (const s of this.swimmers) actorDraw(s, cx, cy);
    const actors = [...this.herd, ...this.followers.slice().reverse(), this.james, this.player].filter(a => a && a.visible);
    // keep player drawn above followers on the same row
    const pl = this.player;
    actors.sort((a, b) => (a.py - b.py) || (a === pl ? 1 : b === pl ? -1 : 0));
    for (const a of actors) actorDraw(a, cx, cy);
    // "!" bubble
    if (this.exclaim) {
      const a = this.exclaim.actor;
      const bx = Math.round(a.px - cx + 2), by = Math.round(a.py - cy) - 18 - (this.exclaim.t < 6 ? 6 - this.exclaim.t : 0);
      ctx.fillStyle = COLOR_TEXT; ctx.fillRect(bx, by, 12, 13);
      ctx.fillStyle = COLOR_WHITE; ctx.fillRect(bx + 1, by + 1, 10, 11);
      ctx.fillStyle = COLOR_TEXT; ctx.fillRect(bx + 5, by + 2, 2, 6); ctx.fillRect(bx + 5, by + 9, 2, 2);
      ctx.fillStyle = COLOR_WHITE; ctx.fillRect(bx + 4, by + 13, 4, 1);
      ctx.fillStyle = COLOR_TEXT; ctx.fillRect(bx + 5, by + 13, 2, 2);
    }
    for (const h of this.hearts) drawText('♥', h.x - cx, h.y - cy, h.c || '#e04870');
    Dialog.draw();
    LetterView.draw();
  },
};

function faceToward(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? DIR.right : DIR.left;
  if (dy !== 0) return dy > 0 ? DIR.down : DIR.up;
  return a.dir;
}
