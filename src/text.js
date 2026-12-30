/* Bitmap font rendering, 9-slice boxes, dialogue box, letter viewer. */

const Font = {
  map: null, widths: null, cell: 8, cache: {},
  init() {
    const j = JSON_DATA.font || { chars: '', widths: [], cell: 8 };
    this.cell = j.cell || 8;
    this.map = new Map();
    Array.from(j.chars).forEach((ch, i) => this.map.set(ch, i));
    this.widths = j.widths;
  },
  index(ch) {
    if (this.map.has(ch)) return this.map.get(ch);
    // graceful fallbacks
    const alt = { '’': "'", '‘': "'", '“': '"', '”': '"', '—': '-', '–': '-', '♪': '♥', '>': '▶', '[': '(', ']': ')', '{': '(', '}': ')', '=': '-', '_': '-', '+': '&' }[ch];
    if (alt && this.map.has(alt)) return this.map.get(alt);
    return this.map.has('?') ? this.map.get('?') : 0;
  },
  tinted(color) {
    if (this.cache[color]) return this.cache[color];
    const img = IMG.font;
    if (!ready(img)) return null;
    const [c, cx] = makeCanvas(img.width, img.height);
    cx.drawImage(img, 0, 0);
    cx.globalCompositeOperation = 'source-in';
    cx.fillStyle = color;
    cx.fillRect(0, 0, img.width, img.height);
    this.cache[color] = c;
    return c;
  },
  charWidth(ch) {
    if (ch === ' ') { const i = this.map.get(' '); return (i !== undefined ? this.widths[i] : 4) + 1; }
    return (this.widths[this.index(ch)] || 6) + 1;
  },
};

function measureText(str) {
  let w = 0;
  for (const ch of str) w += Font.charWidth(ch);
  return Math.max(0, w - 1);
}

function drawText(str, x, y, color, cx) {
  cx = cx || ctx;
  const f = Font.tinted(color || COLOR_TEXT);
  if (!f) return;
  const cell = Font.cell;
  x = Math.round(x); y = Math.round(y);
  for (const ch of String(str)) {
    if (ch !== ' ') {
      const i = Font.index(ch);
      cx.drawImage(f, i * cell, 0, cell, cell, x, y, cell, cell);
    }
    x += Font.charWidth(ch);
  }
}

function drawTextCentered(str, cxp, y, color) {
  drawText(str, Math.round(cxp - measureText(str) / 2), y, color);
}

/* Draw text scaled by an integer factor (for titles). */
function drawTextBig(str, x, y, color, scale) {
  const w = measureText(str) + 2, h = Font.cell;
  const [c, cx] = makeCanvas(Math.max(1, w), h);
  drawText(str, 0, 0, color, cx);
  ctx.drawImage(c, Math.round(x), Math.round(y), w * scale, h * scale);
}
function drawTextBigCentered(str, cxp, y, color, scale, shadow) {
  const w = measureText(str) * scale;
  const x = Math.round(cxp - w / 2);
  if (shadow) drawTextBig(str, x + scale, y + scale, shadow, scale);
  drawTextBig(str, x, y, color, scale);
}

/* Word-wrap into lines no wider than maxW. Honors "\n". */
function wrapText(str, maxW) {
  const out = [];
  for (const para of String(str).split('\n')) {
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (measureText(test) <= maxW || !line) {
        line = test;
        // hard-break a single word that is too long
        while (measureText(line) > maxW && line.length > 1) {
          let cut = line.length - 1;
          while (cut > 1 && measureText(line.slice(0, cut)) > maxW) cut--;
          out.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      } else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

/* 9-slice box from assets/ui/box.png */
function drawBox(x, y, w, h) {
  const img = IMG.box;
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  if (!ready(img)) {
    ctx.fillStyle = COLOR_WHITE; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = COLOR_TEXT; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    return;
  }
  const c = Math.floor(img.width / 3), cy = Math.floor(img.height / 3);
  const mw = img.width - 2 * c, mh = img.height - 2 * cy;
  const iw = w - 2 * c, ih = h - 2 * cy;
  // center
  if (iw > 0 && ih > 0) ctx.drawImage(img, c, cy, mw, mh, x + c, y + cy, iw, ih);
  // edges
  if (iw > 0) {
    ctx.drawImage(img, c, 0, mw, cy, x + c, y, iw, cy);
    ctx.drawImage(img, c, img.height - cy, mw, cy, x + c, y + h - cy, iw, cy);
  }
  if (ih > 0) {
    ctx.drawImage(img, 0, cy, c, mh, x, y + cy, c, ih);
    ctx.drawImage(img, img.width - c, cy, c, mh, x + w - c, y + cy, c, ih);
  }
  // corners
  ctx.drawImage(img, 0, 0, c, cy, x, y, c, cy);
  ctx.drawImage(img, img.width - c, 0, c, cy, x + w - c, y, c, cy);
  ctx.drawImage(img, 0, img.height - cy, c, cy, x, y + h - cy, c, cy);
  ctx.drawImage(img, img.width - c, img.height - cy, c, cy, x + w - c, y + h - cy, c, cy);
}

/* ---------------- Dialogue box ---------------- */
const Dialog = {
  active: false,
  pages: [], page: 0, shown: 0, timer: 0, opts: {}, blipCount: 0,
  BOX: { x: 0, y: 112, w: 240, h: 48 },
  open(messages, opts) {
    if (!Array.isArray(messages)) messages = [messages];
    this.opts = opts || {};
    this.pages = [];
    for (const m of messages) {
      const lines = wrapText(fmt(m), 216);
      for (let i = 0; i < lines.length; i += 2) this.pages.push(lines.slice(i, i + 2));
    }
    if (!this.pages.length) this.pages.push(['']);
    this.page = 0; this.shown = 0; this.timer = 0;
    this.active = true;
  },
  close() { this.active = false; },
  pageLen() { return this.pages[this.page].join('').length + 1; },
  pageDone() { return this.shown >= this.pageLen(); },
  update() {
    if (!this.active) return;
    if (!this.pageDone()) {
      const prev = Math.floor(this.shown);
      this.shown += Input.held('a') ? 3 : 1;
      if (Input.pressed('a') || Input.pressed('b')) this.shown = this.pageLen();
      const now = Math.floor(this.shown);
      if (now !== prev) {
        this.blipCount++;
        if (this.blipCount % 3 === 0) Sound.sfx('blip');
      }
      Input.consume();
      this.timer = 0;
      return;
    }
    if (this.opts.hold) return; // stays on screen until the script replaces/closes it
    this.timer++;
    const auto = this.opts.auto && this.timer >= this.opts.auto;
    if (Input.pressed('a') || Input.pressed('b') || auto) {
      Input.consume();
      if (!auto) Sound.sfx('select');
      if (this.page < this.pages.length - 1) {
        this.page++; this.shown = 0; this.timer = 0;
      } else {
        this.active = false;
        if (this.opts.onDone) this.opts.onDone();
      }
    }
  },
  draw() {
    if (!this.active) return;
    const b = this.BOX;
    drawBox(b.x, b.y, b.w, b.h);
    const lines = this.pages[this.page];
    let remaining = Math.floor(this.shown);
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].slice(0, Math.max(0, remaining));
      remaining -= lines[i].length;
      drawText(s, 12, i === 0 ? 126 : 142);
    }
    if (this.pageDone() && !this.opts.auto && !this.opts.hold && Math.floor(Game.frame / 16) % 2 === 0) {
      drawText('▼', 222, 147);
    }
  },
};

/* ---------------- Letter viewer (full-screen paper) ---------------- */
const LetterView = {
  active: false, pages: [], page: 0, onClose: null, t: 0,
  X: 8, Y: 4, PW: 224, PH: 152, LINE_H: 11, LINES: 11,
  open(paragraphs, onClose) {
    if (!Array.isArray(paragraphs)) paragraphs = [paragraphs];
    const lines = [];
    paragraphs.forEach((p, i) => {
      if (i > 0) lines.push('');
      for (const l of wrapText(fmt(p), this.PW - 28)) lines.push(l);
    });
    this.pages = [];
    let cur = [];
    for (const l of lines) {
      if (cur.length === 0 && l === '') continue;
      cur.push(l);
      if (cur.length >= this.LINES) { this.pages.push(cur); cur = []; }
    }
    if (cur.length || !this.pages.length) this.pages.push(cur);
    this.page = 0; this.onClose = onClose || null; this.active = true; this.t = 0;
    Sound.sfx('paper');
  },
  update() {
    if (!this.active) return;
    this.t++;
    if (this.t < 10) { Input.consume(); return; }
    if (Input.pressed('a')) {
      Input.consume();
      if (this.page < this.pages.length - 1) { this.page++; this.t = 4; Sound.sfx('paper'); }
      else {
        this.active = false;
        Sound.sfx('select');
        if (this.onClose) this.onClose();
      }
    } else if (Input.pressed('b') || Input.pressed('left')) {
      Input.consume();
      if (this.page > 0) { this.page--; this.t = 4; Sound.sfx('paper'); }
    } else if (Input.pressed('right')) {
      Input.consume();
      if (this.page < this.pages.length - 1) { this.page++; this.t = 4; Sound.sfx('paper'); }
    }
  },
  draw() {
    if (!this.active) return;
    ctx.fillStyle = 'rgba(24,24,40,0.6)';
    ctx.fillRect(0, 0, W, H);
    const { X, Y, PW, PH } = this;
    // paper with pixel border
    ctx.fillStyle = '#5a3c28'; ctx.fillRect(X, Y, PW, PH);
    ctx.fillStyle = '#f4e8c8'; ctx.fillRect(X + 1, Y + 1, PW - 2, PH - 2);
    ctx.fillStyle = '#c8a878';
    ctx.fillRect(X + 4, Y + 4, PW - 8, 1); ctx.fillRect(X + 4, Y + PH - 5, PW - 8, 1);
    ctx.fillRect(X + 4, Y + 4, 1, PH - 8); ctx.fillRect(X + PW - 5, Y + 4, 1, PH - 8);
    // corner hearts
    ctx.fillStyle = '#d05070';
    for (const [cx, cy] of [[X + 2, Y + 2], [X + PW - 5, Y + 2], [X + 2, Y + PH - 5], [X + PW - 5, Y + PH - 5]]) {
      ctx.fillRect(cx, cy, 3, 3);
    }
    const lines = this.pages[this.page] || [];
    for (let i = 0; i < lines.length; i++) {
      drawText(lines[i], X + 14, Y + 12 + i * this.LINE_H, '#3a2818');
    }
    if (this.pages.length > 1) {
      drawText((this.page + 1) + '/' + this.pages.length, X + 14, Y + PH - 16, '#8a6848');
    }
    if (Math.floor(Game.frame / 16) % 2 === 0) {
      drawText(this.page < this.pages.length - 1 ? '▼' : '♥', X + PW - 18, Y + PH - 16, '#3a2818');
    }
  },
};
