/* Gen-1 style battle: MUDKIP vs JAMES' PIDOVE. Real but forgiving. */

const MY_MOVES = [
  { name: 'TACKLE', type: 'NORMAL', dmg: 6, anim: 'lunge' },
  { name: 'WATER GUN', type: 'WATER', dmg: 7, anim: 'water' },
  { name: 'GROWL', type: 'NORMAL', dmg: 0, anim: 'growl', after: "Enemy PIDOVE's ATTACK fell!" },
  { name: 'MUD-SLAP', type: 'GROUND', dmg: 5, anim: 'mud', after: "Enemy PIDOVE's accuracy fell!" },
];
const EN_MOVES = [
  { name: 'GUST', dmg: 4, anim: 'gust' },
  { name: 'QUICK ATTACK', dmg: 3, anim: 'quick' },
  { name: 'GROWL', dmg: 0, anim: 'growl', after: "MUDKIP's ATTACK fell!" },
];

// sprite anchors (bottom-center)
const EN_ANCHOR = { x: 184, y: 58 };
const MY_ANCHOR = { x: 48, y: 112 };

const Battle = {
  script: null,
  enter() {
    this.enemy = { name: 'PIDOVE', hp: 20, max: 20, shown: 20, visible: false, scale: 1, blink: 0, drop: 0, dx: 0, fainted: false };
    this.mine = { name: 'MUDKIP', hp: 20, max: 20, shown: 20, visible: false, scale: 1, blink: 0, dx: 0 };
    this.trainerX = W + 10;   // JAMES pic, left edge x
    this.herX = -80;          // MAO back pic, left edge x
    this.showTrainer = true; this.showHer = true;
    this.showEnemyInfo = false; this.showMyInfo = false;
    this.menu = null; this.fx = null; this.turns = 0;
    Dialog.close();
    Sound.playMusic(SONGS.battle);
    this.script = this.main();
  },

  update() {
    if (Dialog.active) Dialog.update();
    for (const m of [this.enemy, this.mine]) {
      if (m.shown > m.hp) m.shown = Math.max(m.hp, m.shown - 0.2);
      else if (m.shown < m.hp) m.shown = Math.min(m.hp, m.shown + 0.2);
      if (m.blink > 0) m.blink--;
    }
    if (this.fx) this.fx.t++;
    if (this.script) {
      const r = this.script.next();
      if (r.done) this.script = null;
    }
  },

  /* ---------- script pieces ---------- */
  * text(msg) {            // shows a line and keeps it up while the script continues
    Dialog.open(msg, { hold: true });
    while (!Dialog.pageDone()) yield;
    yield* waitFrames(24);
  },
  * waitHp(m) { while (Math.abs(m.shown - m.hp) > 0.01) yield; yield* waitFrames(8); },
  * popIn(m) {
    Sound.sfx('spawn');
    m.visible = true;
    for (const s of [0.33, 0.66, 1]) { m.scale = s; yield* waitFrames(5); }
  },

  * main() {
    // intro slide-in
    for (let t = 0; t <= 60; t++) {
      const k = t / 60;
      this.trainerX = Math.round(lerp(W + 10, EN_ANCHOR.x - 24, k));
      this.herX = Math.round(lerp(-80, MY_ANCHOR.x - 32, k));
      yield;
    }
    yield* say(TEXT.battleWants);
    for (let t = 0; t <= 20; t++) { this.trainerX = Math.round(lerp(EN_ANCHOR.x - 24, W + 10, t / 20)); yield; }
    this.showTrainer = false;
    yield* this.popIn(this.enemy);
    this.showEnemyInfo = true;
    yield* say(TEXT.battleSendOut);
    for (let t = 0; t <= 20; t++) { this.herX = Math.round(lerp(MY_ANCHOR.x - 32, -80, t / 20)); yield; }
    this.showHer = false;
    Dialog.open(TEXT.battleGo, { hold: true });
    while (!Dialog.pageDone()) yield;
    yield* this.popIn(this.mine);
    this.showMyInfo = true;
    yield* waitFrames(30);

    // battle loop
    while (this.enemy.hp > 0) {
      Dialog.close();
      const choice = yield* this.mainMenu();
      if (choice === 0) {
        const mv = yield* this.fightMenu();
        if (mv === null) continue;
        yield* this.doTurn(mv);
      } else if (choice === 1) {
        yield* say(TEXT.battlePkmnJoke);
      } else if (choice === 2) {
        yield* say(TEXT.battleItemJoke);
      } else {
        yield* say(TEXT.battleRunJoke);
      }
    }

    // victory
    Sound.sfx('faint');
    for (let t = 0; t <= 18; t++) { this.enemy.drop = t / 18; yield; }
    this.enemy.visible = false; this.enemy.fainted = true;
    this.showEnemyInfo = false;
    yield* say(TEXT.battleEnemyFainted);
    Sound.playMusic(SONGS.victory);
    this.showTrainer = true;
    for (let t = 0; t <= 30; t++) { this.trainerX = Math.round(lerp(W + 10, EN_ANCHOR.x - 24, t / 30)); yield; }
    yield* say([TEXT.battleDefeated, TEXT.battleWin]);
    yield* waitFrames(10);
    Sound.stopMusic();
    Fade.start(() => OW.resume('battleWon'), { dur: 20 });
    yield* waitFrames(60);
  },

  * mainMenu() {
    this.menu = { type: 'main', idx: this.lastMain || 0 };
    for (;;) {
      yield;
      const m = this.menu;
      if (Input.pressed('left') || Input.pressed('right')) { m.idx ^= 1; Sound.sfx('cursor'); }
      if (Input.pressed('up') || Input.pressed('down')) { m.idx ^= 2; Sound.sfx('cursor'); }
      if (Input.pressed('a')) {
        Input.consume(); Sound.sfx('select');
        this.lastMain = m.idx;
        this.menu = null;
        return m.idx;
      }
    }
  },
  * fightMenu() {
    this.menu = { type: 'fight', idx: this.lastMove || 0 };
    for (;;) {
      yield;
      const m = this.menu;
      if (Input.pressed('up')) { m.idx = (m.idx + 3) % 4; Sound.sfx('cursor'); }
      if (Input.pressed('down')) { m.idx = (m.idx + 1) % 4; Sound.sfx('cursor'); }
      if (Input.pressed('b')) { Input.consume(); this.menu = null; return null; }
      if (Input.pressed('a')) {
        Input.consume(); Sound.sfx('select');
        this.lastMove = m.idx; this.menu = null;
        return m.idx;
      }
    }
  },

  * anim(kind, fromMine) {
    this.fx = { kind, t: 0, mine: fromMine };
    const actor = fromMine ? this.mine : this.enemy;
    if (kind === 'lunge' || kind === 'quick') {
      const dir = fromMine ? 1 : -1, n = kind === 'quick' ? 4 : 6;
      for (let i = 0; i < n; i++) { actor.dx = dir * (i + 1) * 2; yield; }
      for (let i = n; i >= 0; i--) { actor.dx = dir * i * 2; yield; }
    } else if (kind === 'water' || kind === 'mud') {
      Sound.sfx(kind === 'water' ? 'water' : 'hitSmall');
      yield* waitFrames(26);
    } else if (kind === 'gust') {
      Sound.sfx('gust');
      yield* waitFrames(30);
    } else if (kind === 'growl') {
      Sound.sfx('growl');
      yield* waitFrames(30);
    }
    this.fx = null;
  },

  * doTurn(i) {
    const mv = MY_MOVES[i];
    this.turns++;
    yield* this.text('MUDKIP used ' + mv.name + '!');
    yield* this.anim(mv.anim, true);
    if (mv.dmg) {
      const dmg = mv.dmg + randInt(0, 1);
      this.enemy.hp = Math.max(0, this.enemy.hp - dmg);
      this.enemy.blink = 24;
      Sound.sfx('hit');
      yield* this.waitHp(this.enemy);
      if (mv.type === 'WATER' && this.enemy.hp > 0 && Math.random() < 0.5) yield* say(["It's super effective... jk"]);
    }
    if (mv.after && this.enemy.hp > 0) yield* say([mv.after]);
    if (this.enemy.hp <= 0) return;

    // PIDOVE's turn (forgiving: growls more when MUDKIP is low)
    let em;
    if (this.mine.hp <= 6 && Math.random() < 0.6) em = EN_MOVES[2];
    else em = EN_MOVES[randInt(0, 2)];
    yield* this.text('Enemy PIDOVE used ' + em.name + '!');
    yield* this.anim(em.anim, false);
    if (em.dmg) {
      const dmg = em.dmg + randInt(0, 1);
      const was = this.mine.hp;
      this.mine.hp = Math.max(1, this.mine.hp - dmg);   // MUDKIP never goes below 1 HP
      this.mine.blink = 24;
      Sound.sfx('hit');
      for (let k = 0; k < 14; k++) { Game.shakeX = (k % 4 < 2 ? 2 : -2); yield; }
      Game.shakeX = 0;
      yield* this.waitHp(this.mine);
      if (this.mine.hp === 1 && was <= 1 + dmg) yield* say(['MUDKIP is hanging in there for the birthday!']);
    }
    if (em.after) yield* say([em.after]);
  },

  /* ---------- drawing ---------- */
  drawMon(img, m, anchor, isEnemy) {
    if (!ready(img) || !m.visible) return;
    if (m.blink > 0 && Math.floor(m.blink / 3) % 2 === 1) return;
    const w = img.width, h = img.height;
    const sw = Math.max(1, Math.round(w * m.scale)), sh = Math.max(1, Math.round(h * m.scale));
    const x = Math.round(anchor.x - sw / 2 + m.dx), y = anchor.y - sh;
    if (isEnemy && m.drop > 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, sw, sh); ctx.clip();
      ctx.drawImage(img, x, y + Math.round(m.drop * sh), sw, sh);
      ctx.restore();
    } else {
      ctx.drawImage(img, x, y, sw, sh);
    }
  },

  drawHpBar(x, y, frac) {
    // tiny "HP:" label
    ctx.fillStyle = COLOR_TEXT;
    const px = [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [2, 0], [2, 1], [2, 2], [2, 3], [2, 4],
      [4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [5, 0], [6, 1], [5, 2], [8, 1], [8, 3]];
    for (const [dx, dy] of px) ctx.fillRect(x + dx, y + dy, 1, 1);
    const bx = x + 11, bw = 48;
    ctx.fillRect(bx + 1, y, bw - 2, 5); ctx.fillRect(bx, y + 1, bw, 3);
    ctx.fillStyle = COLOR_WHITE; ctx.fillRect(bx + 1, y + 1, bw - 2, 3);
    const fill = Math.round((bw - 2) * clamp(frac, 0, 1));
    ctx.fillStyle = frac > 0.5 ? '#48a058' : frac > 0.2 ? '#e0b830' : '#d04838';
    if (fill > 0) ctx.fillRect(bx + 1, y + 1, fill, 3);
  },

  draw() {
    ctx.fillStyle = COLOR_WHITE; ctx.fillRect(0, 0, W, H);
    // trainer pics / pokemon
    if (this.showTrainer && ready(IMG.b_me)) {
      const im = IMG.b_me;
      ctx.drawImage(im, this.trainerX + 24 - Math.round(im.width / 2), EN_ANCHOR.y - im.height);
    }
    this.drawMon(IMG.b_pidove, this.enemy, EN_ANCHOR, true);
    if (this.showHer && ready(IMG.b_her)) {
      const im = IMG.b_her;
      ctx.drawImage(im, this.herX + 32 - Math.round(im.width / 2), MY_ANCHOR.y - im.height);
    }
    this.drawMon(IMG.b_mudkip, this.mine, MY_ANCHOR, false);

    // move effects
    const f = this.fx;
    if (f) {
      if (f.kind === 'water' || f.kind === 'mud') {
        ctx.fillStyle = f.kind === 'water' ? '#3878e0' : '#8a5a30';
        for (let i = 0; i < 5; i++) {
          const k = clamp((f.t - i * 3) / 16, 0, 1);
          if (k <= 0 || k >= 1) continue;
          const x = lerp(MY_ANCHOR.x + 20, EN_ANCHOR.x, k), y = lerp(MY_ANCHOR.y - 40, EN_ANCHOR.y - 22, k) - Math.sin(k * Math.PI) * 10;
          ctx.fillRect(Math.round(x), Math.round(y), 4, 4);
          ctx.fillStyle = f.kind === 'water' ? '#a8d0f8' : '#c8945a';
          ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 2, 2);
          ctx.fillStyle = f.kind === 'water' ? '#3878e0' : '#8a5a30';
        }
      } else if (f.kind === 'gust') {
        ctx.fillStyle = '#a0a0b8';
        for (let i = 0; i < 6; i++) {
          const a = f.t * 0.3 + i * 1.05, r = 10 + (i % 3) * 6;
          ctx.fillRect(Math.round(MY_ANCHOR.x + Math.cos(a) * r * 1.4), Math.round(MY_ANCHOR.y - 30 + Math.sin(a) * r), 5, 1);
        }
      } else if (f.kind === 'growl') {
        const ox = f.mine ? MY_ANCHOR.x + 30 : EN_ANCHOR.x - 30, oy = f.mine ? MY_ANCHOR.y - 44 : EN_ANCHOR.y - 30;
        const dir = f.mine ? 1 : -1;
        for (let i = 0; i < 3; i++) {
          const d = ((f.t + i * 8) % 24) / 24;
          drawText('~', ox + dir * d * 24, oy + (i - 1) * 8 - d * 4);
        }
      }
    }

    // enemy info (top-left)
    if (this.showEnemyInfo) {
      const e = this.enemy;
      drawText(e.name, 10, 6);
      drawText(':L5', 42, 15);
      this.drawHpBar(20, 26, e.shown / e.max);
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillRect(12, 24, 1, 10);       // vertical
      ctx.fillRect(12, 33, 84, 1);       // baseline
      ctx.fillRect(93, 31, 1, 2); ctx.fillRect(94, 32, 1, 1); ctx.fillRect(96, 33, 1, 1); // arrow tip
      ctx.fillRect(95, 32, 1, 2);
    }
    // player info (right)
    if (this.showMyInfo) {
      const m = this.mine;
      drawText(m.name, 132, 62);
      drawText(':L5', 180, 70);
      this.drawHpBar(140, 82, m.shown / m.max);
      const cur = Math.ceil(m.shown - 0.001);
      const pad = (n) => (n < 10 ? ' ' : '') + n;
      drawText(pad(cur) + '/ ' + pad(m.max), 164, 92);
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillRect(227, 80, 1, 25);      // vertical
      ctx.fillRect(130, 104, 98, 1);     // baseline
      ctx.fillRect(129, 103, 1, 2); ctx.fillRect(128, 104, 1, 1); ctx.fillRect(130, 102, 1, 2); // arrow tip
    }

    // bottom UI
    if (Dialog.active) {
      Dialog.draw();
    } else {
      drawBox(0, 112, 240, 48);
      if (this.menu && this.menu.type === 'main') {
        drawBox(96, 112, 144, 48);
        const items = ['FIGHT', 'PKMN', 'ITEM', 'RUN'];
        items.forEach((s, i) => {
          const x = i % 2 ? 188 : 120, y = i < 2 ? 126 : 142;
          drawText(s, x, y);
          if (this.menu.idx === i) drawText('▶', x - 9, y);
        });
      } else if (this.menu && this.menu.type === 'fight') {
        drawBox(0, 112, 72, 48);
        const mv = MY_MOVES[this.menu.idx];
        drawText('TYPE/', 8, 124);
        drawText(mv.type, 14, 138);
        drawBox(66, 106, 174, 54);
        MY_MOVES.forEach((m, i) => {
          drawText(m.name, 84, 114 + i * 10);
          if (this.menu.idx === i) drawText('▶', 75, 114 + i * 10);
        });
      }
    }
  },
};
