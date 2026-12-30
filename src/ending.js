/* Ending cutscene (runs on the overworld) + the final birthday card. */

function* delayed(n, gen) { yield* waitFrames(n); yield* gen; }

function* endingScript(ow) {
  const p = ow.player;
  yield* waitFrames(8);
  yield* say(TEXT.endingHold);
  Sound.playMusic(SONGS.ending);
  ow.music = 'ending';

  // pan the camera to the cake
  ow.camFocus = { x: (CAKE_T.x + 1.5) * TILE, y: CAKE_T.y * TILE + 38 }; // keeps everyone above the text box

  // MAO steps up to the cake (followers trail behind)
  const spotP = [CAKE_T.x, CAKE_T.y - 2];
  const dirs = ow.bfs(p.x, p.y, spotP[0], spotP[1]);
  if (dirs) yield* ow.playerWalk(dirs);
  p.dir = DIR.down;
  yield* waitUntil(() => ow.cameraSettled());
  yield* waitFrames(10);

  // followers walk around the cake and settle in a circle
  const spots = [
    [CAKE_T.x - 2, CAKE_T.y + 1, DIR.right],   // west
    [CAKE_T.x + 4, CAKE_T.y + 1, DIR.left],    // east
    [CAKE_T.x - 1, CAKE_T.y + 3, DIR.up],      // south-west
    [CAKE_T.x + 3, CAKE_T.y + 3, DIR.up],      // south-east
  ];
  const gens = ow.followers.map((f, i) => {
    const s = spots[i % spots.length];
    return delayed(i * 14, (function* () {
      yield* ow.walkTo(f, s[0], s[1], 10);
      f.dir = s[2];
    })());
  });
  yield* parallel(...gens);
  for (const f of ow.followers) ow.hearts.push({ x: f.px + 5, y: f.py - 14, t: 0 });
  Sound.sfx('happy');
  yield* waitFrames(40);

  // JAMES walks in from the east side of the clearing
  const j = ow.james;
  j.visible = true; j.solid = false;
  j.x = MAP_W - 1; j.y = CAKE_T.y - 2; j.px = j.x * TILE; j.py = j.y * TILE; j.dir = DIR.left;
  yield* ow.walkTo(j, CAKE_T.x + 2, CAKE_T.y - 2, 10);
  j.dir = DIR.left; p.dir = DIR.right;
  yield* waitFrames(20);
  yield* say(TEXT.endingJames);
  yield* say(TEXT.FINAL_MESSAGE);
  j.dir = DIR.down; p.dir = DIR.down;
  for (let i = 0; i < 10; i++) {
    ow.hearts.push({ x: (CAKE_T.x + 1.5) * TILE + rand(-30, 30), y: (CAKE_T.y) * TILE + rand(-10, 20), t: randInt(0, 40), c: ['#e04870', '#f8a8c0', '#f8d030'][i % 3] });
  }
  yield* waitFrames(90);
  Fade.start(() => Game.setScene(Card), { dur: 40, color: '#f8f8f8' });
  yield* waitFrames(100);
}

/* ---------------- Happy Birthday card ---------------- */
const Card = {
  enter() {
    this.t = 0;
    this.confetti = [];
    for (let i = 0; i < 50; i++) this.confetti.push(this.makeConfetti(true));
    Sound.playMusic(SONGS.ending);
  },
  makeConfetti(anyY) {
    const cols = ['#e04870', '#f8d030', '#58b8f0', '#68c868', '#b878e8', '#f89048'];
    return { x: rand(0, W), y: anyY ? rand(-H, H) : rand(-20, -4), vy: rand(0.3, 0.8), vx: rand(-0.2, 0.2), c: cols[randInt(0, cols.length - 1)], s: randInt(1, 2) };
  },
  update() {
    this.t++;
    for (const c of this.confetti) {
      c.y += c.vy; c.x += c.vx + Math.sin((this.t + c.y) * 0.03) * 0.2;
      if (c.y > H + 4) Object.assign(c, this.makeConfetti(false));
    }
  },
  draw() {
    ctx.fillStyle = '#fbe4ea'; ctx.fillRect(0, 0, W, H);
    // pixel border
    ctx.fillStyle = '#d05878'; ctx.fillRect(4, 4, W - 8, 2); ctx.fillRect(4, H - 6, W - 8, 2); ctx.fillRect(4, 4, 2, H - 8); ctx.fillRect(W - 6, 4, 2, H - 8);
    ctx.fillStyle = '#f0a8bc'; ctx.fillRect(8, 8, W - 16, 1); ctx.fillRect(8, H - 9, W - 16, 1); ctx.fillRect(8, 8, 1, H - 16); ctx.fillRect(W - 9, 8, 1, H - 16);
    for (const c of this.confetti) { ctx.fillStyle = c.c; ctx.fillRect(Math.round(c.x), Math.round(c.y), c.s + 1, c.s); }

    const bob = Math.floor(this.t / 30) % 2;
    drawTextBigCentered(fmt(TEXT.cardTitle), 120, 16, '#d04870', 2, '#f8f8f8');
    drawTextBigCentered(fmt(TEXT.cardName), 120, 38, '#384890', 2, '#f8f8f8');

    // cake + friends
    const ck = IMG.cake;
    const cw = ready(ck) ? ck.width : 48, chh = ready(ck) ? ck.height : 48;
    drawImg(ck, 120 - cw / 2, 108 - chh);
    const friends = [['her', 80, 92], ['me', 144, 92], ['mudkip', 52, 98], ['pidove', 172, 98], ['wooloo', 30, 112], ['wooper', 194, 112]];
    friends.forEach(([k, x, y], i) => {
      const fr = Math.floor((this.t + i * 10) / 20) % 2 ? 1 : 0;
      drawCharFrame(IMG[k], DIR.down, fr === 1 && i > 1 ? 1 : 0, x, y - ((this.t / 20 + i) % 2 < 1 ? 0 : 1));
    });
    for (let i = 0; i < 4; i++) {
      const hx = 40 + i * 52, hy = 66 + Math.sin(this.t * 0.05 + i) * 3;
      drawText('♥', hx, hy, i % 2 ? '#e04870' : '#f8a8c0');
    }
    drawTextCentered(fmt(TEXT.cardSign), 120, 138 + bob, '#7a3a50');
  },
};
