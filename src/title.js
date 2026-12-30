/* Title screen: a little pixel scene with MAO and MUDKIP strolling along a path. */

const Title = {
  enter() {
    this.t = 0;
    this.leaving = false;
    Sound.playMusic(SONGS.title);
  },
  update() {
    this.t++;
    if (this.leaving) return;
    if (this.t > 20 && (Input.pressed('a') || Input.pressed('start') || Input.mouse.pressed)) {
      Input.consume();
      Sound.unlock();
      Sound.sfx('select');
      this.leaving = true;
      Sound.stopMusic();
      Fade.start(() => startStage('overworld'), { dur: 24 });
    }
  },
  draw() {
    // ground
    for (let y = 0; y < H; y += TILE) for (let x = 0; x < W; x += TILE) {
      const r = (x * 7 + y * 13) % 11;
      let t = r < 3 ? 'grass2' : 'grass';
      if (y === 112) t = 'path_n';
      else if (y === 128) t = 'path_s';
      else if (r === 5 && y > 64 && y < 112) t = 'flowers';
      drawTile(t, x, y);
    }
    // trees across the top and bottom
    for (let x = -16; x < W; x += 32) {
      drawImg(IMG.tree, x + ((x / 32) % 2 ? 8 : 0), -14);
      drawImg(IMG.tree, x + 16, 140);
    }
    // MAO + MUDKIP walking right, looping across the screen
    const span = W + 64;
    const px = ((this.t * 0.8) % span) - 32;
    const step = Math.floor(this.t / 8) % 4;
    const frame = [1, 0, 3, 2][step];
    drawCharFrame(IMG.mudkip, DIR.right, frame, px - 18, 116);
    drawCharFrame(IMG.her, DIR.right, frame, px, 114);

    // title band
    ctx.fillStyle = 'rgba(248,248,248,0.82)';
    ctx.fillRect(0, 22, W, 64);
    ctx.fillStyle = COLOR_TEXT; ctx.fillRect(0, 22, W, 1); ctx.fillRect(0, 85, W, 1);
    drawTextCentered(fmt(TEXT.titleTop), 120, 27, '#d04870');
    drawTextBigCentered(fmt(TEXT.titleMain), 120, 38, '#384890', 3, '#a8c0f0');
    drawTextBigCentered(fmt(TEXT.titleSub), 120, 66, '#d04870', 2, '#f8c0d0');
    // little hearts
    drawText('♥', 22, 50, '#e04870'); drawText('♥', 212, 50, '#e04870');

    if (Math.floor(this.t / 24) % 2 === 0) {
      ctx.fillStyle = 'rgba(24,24,40,0.6)';
      const s = fmt(TEXT.titlePress), w = measureText(s);
      ctx.fillRect(120 - w / 2 - 4, 93, w + 8, 12);
      drawTextCentered(s, 120, 95, '#f8f8f8');
    }
    drawText('M: mute', 4, H - 10, '#f8f8f8');
  },
};
