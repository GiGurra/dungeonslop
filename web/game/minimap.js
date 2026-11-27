// The minimap: the whole (deep) map in a corner, the heroes and gremlins on it, the
// part the camera sees, and click or drag to look somewhere else. Canvas 2D, drawn from
// code. tileColor and the px <-> tile mapping are pure (game/minimap.test.mjs).

const COL = {
  bedrock: [10, 8, 8], rock: [72, 56, 46], gold: [170, 140, 50], artifact: [72, 56, 46],
  floor: [150, 118, 86], heart: [220, 50, 70], portal: [100, 170, 255],
  pen: [120, 80, 140], spikes: [140, 140, 150], treasure: [190, 150, 50], library: [70, 110, 140], golem: [150, 80, 50],
};

// tileColor: [r, g, b] for a decoded tile; rock darkens with depth (row y), a marked
// tile is gold. Artifacts look like plain rock: they're buried.
export function tileColor(t, y) {
  if (!t) return [0, 0, 0];
  if (t.mark) return [230, 180, 60];
  let c = COL[t.room !== 'none' && t.room ? t.room : t.kind] || COL.rock;
  if (t.kind === 'rock' || t.kind === 'artifact') {
    const k = 1 - Math.min(4, Math.max(0, Math.floor((y - 20) / 14))) * 0.12;
    c = c.map((v) => Math.round(v * k));
  }
  return c;
}

// The minimap shows a w x h map at px tile pixels each.
export const toMap = (x, y, px) => [x * px, y * px];
export const fromMap = (mx, my, px) => [mx / px, my / px];

export class Minimap {
  constructor(parent, onJump) {
    this.c = document.createElement('canvas');
    this.c.className = 'minimap panel';
    this.c.title = 'click or drag to look there';
    parent.appendChild(this.c);
    this.ctx = this.c.getContext('2d');
    this.tiles = document.createElement('canvas');
    this.key = '';
    this.px = 3;
    let down = false;
    const jump = (ev) => {
      const r = this.c.getBoundingClientRect();
      onJump(...fromMap(ev.clientX - r.left, ev.clientY - r.top, this.px));
    };
    this.c.addEventListener('mousedown', (ev) => { if (ev.button === 0) { down = true; jump(ev); ev.preventDefault(); } });
    window.addEventListener('mousemove', (ev) => { if (down) jump(ev); });
    window.addEventListener('mouseup', () => { down = false; });
  }

  // draw: the tiles (cached until they change), the figures, the view's footprint.
  draw(store, now, foot) {
    const s = store.cur;
    if (!s) return;
    const px = this.px = Math.max(1, Math.min(4, Math.floor(Math.min(window.innerHeight * 0.4, 300) / s.h)));
    const W = s.w * px, H = s.h * px;
    if (this.c.width !== W || this.c.height !== H) { this.c.width = W; this.c.height = H; this.key = ''; }
    const key = `${s.tilesVer}`;
    if (key !== this.key) {
      this.tiles.width = s.w; this.tiles.height = s.h;
      const tc = this.tiles.getContext('2d'), img = tc.createImageData(s.w, s.h);
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const c = tileColor(store.tile(x, y), y), o = (y * s.w + x) * 4;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
      }
      tc.putImageData(img, 0, 0);
      this.key = key;
    }
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.tiles, 0, 0, W, H);
    const dot = (x, y, col, r) => { ctx.fillStyle = col; ctx.fillRect(x * px - r, y * px - r, 2 * r, 2 * r); };
    for (const m of s.minions) { const p = store.pos('minions', m.id, now); dot(p.x, p.y, '#7ad04a', 1); }
    for (const h of s.heroes) {
      if (h.state === 'town' || h.state === 'carried' || h.state === 'gone') continue;
      const p = store.pos('heroes', h.id, now);
      dot(p.x, p.y, h.state === 'dead' ? '#888' : '#fff2c0', 1.5);
    }
    if (foot) {
      ctx.strokeStyle = 'rgba(255, 224, 128, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      foot.forEach(([x, y], i) => (i ? ctx.lineTo(x * px, y * px) : ctx.moveTo(x * px, y * px)));
      ctx.closePath();
      ctx.stroke();
    }
  }
}
