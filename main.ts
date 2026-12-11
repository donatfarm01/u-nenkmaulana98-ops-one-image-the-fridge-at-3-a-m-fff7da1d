// The Fridge at 3 A.M. — one image, drawn entirely in code.
// A program/v1 entry: writes a single 1024x1024 PNG to /output/entry.png.
// No network, no assets, no randomness: fully deterministic, pure Node built-ins.
//
// The joke: the yogurt that expired last week now haunts the shelf.
// The other foods are frozen mid-sneak around it — the milk leans back in
// alarm, the pickles peek over their jar, the eggs watch from their carton.
// One frame, one ghost, no words at all.

import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const SS = 2; // supersample factor for smooth edges
const S = W * SS;

type RGB = [number, number, number];
type Pt = [number, number];

const fb = new Float32Array(S * S * 3);

function sstep(t: number): number {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}

function blend(x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || y < 0 || x >= S || y >= S || a <= 0.001) return;
  const i = (y * S + x) * 3;
  const ia = 1 - a;
  fb[i] = r * a + fb[i] * ia;
  fb[i + 1] = g * a + fb[i + 1] * ia;
  fb[i + 2] = b * a + fb[i + 2] * ia;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mix(c0: RGB, c1: RGB, t: number): RGB {
  return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
}

// ---- primitives (all coordinates in 1024-space) ----

function rect(x: number, y: number, w: number, h: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor(x * SS));
  const x1 = Math.min(S - 1, Math.ceil((x + w) * SS));
  const y0 = Math.max(0, Math.floor(y * SS));
  const y1 = Math.min(S - 1, Math.ceil((y + h) * SS));
  for (let y2 = y0; y2 <= y1; y2++) {
    for (let x2 = x0; x2 <= x1; x2++) {
      const px = (x2 + 0.5) / SS;
      const py = (y2 + 0.5) / SS;
      const ex = Math.min(px - x, x + w - px, 1);
      const ey = Math.min(py - y, y + h - py, 1);
      const cov = sstep(Math.min(ex, ey) / 1 + 0.5) * 0 + sstep(Math.min(ex, ey));
      if (cov > 0) blend(x2, y2, c[0], c[1], c[2], a * cov);
    }
  }
}

function vgrad(x: number, y: number, w: number, h: number, cTop: RGB, cBot: RGB): void {
  const x0 = Math.max(0, Math.floor(x * SS));
  const x1 = Math.min(S - 1, Math.ceil((x + w) * SS));
  const y0 = Math.max(0, Math.floor(y * SS));
  const y1 = Math.min(S - 1, Math.ceil((y + h) * SS));
  for (let y2 = y0; y2 <= y1; y2++) {
    const t = (y2 / SS - y) / h;
    const c = mix(cTop, cBot, Math.min(1, Math.max(0, t)));
    for (let x2 = x0; x2 <= x1; x2++) blend(x2, y2, c[0], c[1], c[2], 1);
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor((cx - r) * SS));
  const x1 = Math.min(S - 1, Math.ceil((cx + r) * SS));
  const y0 = Math.max(0, Math.floor((cy - r) * SS));
  const y1 = Math.min(S - 1, Math.ceil((cy + r) * SS));
  for (let y2 = y0; y2 <= y1; y2++) {
    for (let x2 = x0; x2 <= x1; x2++) {
      const px = (x2 + 0.5) / SS;
      const py = (y2 + 0.5) / SS;
      const d = Math.hypot(px - cx, py - cy);
      const cov = 1 - sstep((d - (r - 0.7)) / 1.4);
      if (cov > 0) blend(x2, y2, c[0], c[1], c[2], a * cov);
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor((cx - rx) * SS));
  const x1 = Math.min(S - 1, Math.ceil((cx + rx) * SS));
  const y0 = Math.max(0, Math.floor((cy - ry) * SS));
  const y1 = Math.min(S - 1, Math.ceil((cy + ry) * SS));
  for (let y2 = y0; y2 <= y1; y2++) {
    for (let x2 = x0; x2 <= x1; x2++) {
      const px = (x2 + 0.5) / SS;
      const py = (y2 + 0.5) / SS;
      const d = Math.hypot((px - cx) / rx, (py - cy) / ry);
      const cov = 1 - sstep((d - (1 - 0.7 / Math.max(rx, ry))) / (1.4 / Math.max(rx, ry)));
      if (cov > 0) blend(x2, y2, c[0], c[1], c[2], a * cov);
    }
  }
}

function radial(cx: number, cy: number, r: number, c0: RGB, a0: number, c1: RGB, a1: number): void {
  const x0 = Math.max(0, Math.floor((cx - r) * SS));
  const x1 = Math.min(S - 1, Math.ceil((cx + r) * SS));
  const y0 = Math.max(0, Math.floor((cy - r) * SS));
  const y1 = Math.min(S - 1, Math.ceil((cy + r) * SS));
  for (let y2 = y0; y2 <= y1; y2++) {
    for (let x2 = x0; x2 <= x1; x2++) {
      const px = (x2 + 0.5) / SS;
      const py = (y2 + 0.5) / SS;
      const d = Math.hypot(px - cx, py - cy) / r;
      if (d >= 1) continue;
      const t = d * d;
      const c = mix(c0, c1, t);
      blend(x2, y2, c[0], c[1], c[2], lerp(a0, a1, t));
    }
  }
}

// Signed-distance rounded box.
function rrect(x: number, y: number, w: number, h: number, r: number, c: RGB, a = 1): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const bx = w / 2 - r;
  const by = h / 2 - r;
  const x0 = Math.max(0, Math.floor(x * SS));
  const x1 = Math.min(S - 1, Math.ceil((x + w) * SS));
  const y0 = Math.max(0, Math.floor(y * SS));
  const y1 = Math.min(S - 1, Math.ceil((y + h) * SS));
  for (let y2 = y0; y2 <= y1; y2++) {
    for (let x2 = x0; x2 <= x1; x2++) {
      const px = (x2 + 0.5) / SS;
      const py = (y2 + 0.5) / SS;
      const qx = Math.abs(px - cx) - bx;
      const qy = Math.abs(py - cy) - by;
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const d = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
      const cov = 1 - sstep((d + 0.7) / 1.4);
      if (cov > 0) blend(x2, y2, c[0], c[1], c[2], a * cov);
    }
  }
}

function poly(points: Pt[], c: RGB, a = 1): void {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [px, py] of points) {
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }
  const x0 = Math.max(0, Math.floor(minX * SS));
  const x1 = Math.min(S - 1, Math.ceil(maxX * SS));
  const y0 = Math.max(0, Math.floor(minY * SS));
  const y1 = Math.min(S - 1, Math.ceil(maxY * SS));
  for (let y2 = y0; y2 <= y1; y2++) {
    const py = (y2 + 0.5) / SS;
    for (let x2 = x0; x2 <= x1; x2++) {
      const px = (x2 + 0.5) / SS;
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
          inside = !inside;
        }
      }
      if (inside) blend(x2, y2, c[0], c[1], c[2], a);
    }
  }
}

function line(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a = 1): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const pad = w / 2 + 1;
  const x0 = Math.max(0, Math.floor((Math.min(x1, x2) - pad) * SS));
  const x1p = Math.min(S - 1, Math.ceil((Math.max(x1, x2) + pad) * SS));
  const y0 = Math.max(0, Math.floor((Math.min(y1, y2) - pad) * SS));
  const y1p = Math.min(S - 1, Math.ceil((Math.max(y1, y2) + pad) * SS));
  for (let y = y0; y <= y1p; y++) {
    for (let x = x0; x <= x1p; x++) {
      const px = (x + 0.5) / SS;
      const py = (y + 0.5) / SS;
      let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
      t = Math.min(1, Math.max(0, t));
      const d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      const cov = 1 - sstep((d - (w / 2 - 0.7)) / 1.4);
      if (cov > 0) blend(x, y, c[0], c[1], c[2], a * cov);
    }
  }
}

function rot(px: number, py: number, cx: number, cy: number, ang: number): Pt {
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

// ---- palette ----
const NAVY_TOP: RGB = [13, 20, 38];
const NAVY_BOT: RGB = [4, 6, 13];
const WALL: RGB = [16, 26, 48];
const WALL_LIT: RGB = [30, 44, 78];
const SHELF: RGB = [120, 150, 200];
const BULB: RGB = [255, 214, 130];
const BULB_CORE: RGB = [255, 240, 200];
const GHOST: RGB = [242, 247, 255];
const GHOST_SHADE: RGB = [208, 224, 250];
const INK: RGB = [14, 17, 28];
const MILK: RGB = [240, 244, 250];
const MILK_BLUE: RGB = [58, 110, 190];
const PICKLE: RGB = [111, 168, 78];
const PICKLE_DARK: RGB = [74, 122, 52];
const JAR_GLASS: RGB = [150, 190, 130];
const EGG: RGB = [250, 248, 240];
const CUP: RGB = [250, 246, 240];
const CUP_BAND: RGB = [226, 92, 122];
const DRAWER: RGB = [13, 22, 44];

// ---- scene ----
function drawScene(): void {
  // Back wall.
  vgrad(0, 0, W, W, NAVY_TOP, NAVY_BOT);
  // Soft lit patch behind the ghost.
  radial(512, 480, 420, WALL_LIT, 0.55, WALL, 0);

  // Fridge side walls (darker frame).
  rect(0, 0, 46, W, [8, 12, 24], 1);
  rect(W - 46, 0, 46, W, [8, 12, 24], 1);
  rect(0, 0, W, 34, [8, 12, 24], 1);

  // Top shelf with sleepy background jars.
  rrect(120, 208, 90, 96, 14, [22, 34, 60], 1);
  rrect(128, 196, 74, 16, 6, [34, 50, 84], 1);
  rrect(250, 222, 70, 82, 12, [26, 40, 68], 1);
  circle(285, 210, 12, [34, 50, 84], 1);
  rrect(700, 214, 80, 90, 12, [22, 34, 60], 1);
  rrect(706, 202, 68, 14, 6, [34, 50, 84], 1);
  // Top shelf slab.
  rect(46, 302, W - 92, 8, SHELF, 0.10);
  rect(46, 308, W - 92, 3, SHELF, 0.22);

  // Little wall clock showing 3 o'clock — a visual detail, no words.
  circle(150, 138, 44, [228, 234, 244], 1);
  circle(150, 138, 44, INK, 0);
  line(150, 138, 150, 108, 4, INK, 1); // to 12
  line(150, 138, 176, 138, 4, INK, 1); // to 3
  circle(150, 138, 5, INK, 1);

  // Fridge bulb, top right: warm glow + light cone.
  radial(836, 96, 330, BULB, 0.5, BULB, 0);
  poly(
    [
      [800, 120],
      [880, 120],
      [980, 640],
      [640, 640],
    ],
    [255, 220, 150],
    0.05,
  );
  circle(836, 96, 26, BULB_CORE, 1);
  circle(836, 96, 18, BULB, 1);
  circle(830, 90, 7, [255, 255, 255], 1);

  // Crisper drawer at the bottom.
  rrect(60, 868, W - 120, 118, 10, DRAWER, 1);
  rrect(60, 868, W - 120, 10, [24, 38, 68], 1);
  rect(420, 906, 184, 10, [40, 58, 96], 1);

  // Middle shelf slab.
  rect(46, 636, W - 92, 8, SHELF, 0.10);
  rect(46, 642, W - 92, 3, SHELF, 0.22);

  // Soft shadows under the characters.
  ellipse(252, 640, 78, 12, [0, 0, 0], 0.35);
  ellipse(512, 668, 120, 14, [0, 0, 0], 0.35);
  ellipse(792, 644, 72, 12, [0, 0, 0], 0.35);
  ellipse(268, 866, 110, 12, [0, 0, 0], 0.35);

  drawMilk();
  drawPickleJar();
  drawEggs();
  // A cheese wedge catching the bulb light, half-hiding by the jar.
  poly(
    [
      [662, 640],
      [716, 640],
      [716, 600],
    ],
    [245, 200, 80],
    1,
  );
  circle(700, 622, 5, [205, 160, 55], 1);
  circle(688, 632, 4, [205, 160, 55], 1);
  drawGhostAndCup();

  // Vignette: darken the corners so the lit middle pops.
  radial(512, 480, 720, [0, 0, 0], 0, [0, 0, 0], 0.28);
}

// Milk carton leaning back in alarm, wide eyes, cap askew.
function drawMilk(): void {
  const cx = 252;
  const cy = 640;
  const ang = -0.14;
  const p = (x: number, y: number): Pt => rot(x, y, cx, cy, ang);
  // Body + gable.
  poly(
    [p(202, 470), p(302, 470), p(302, 636), p(202, 636)],
    MILK,
    1,
  );
  poly([p(202, 470), p(252, 428), p(302, 470)], MILK, 1);
  // Gable fold lines.
  line(...p(202, 470), ...p(252, 428), 3, [200, 210, 228], 1);
  line(...p(302, 470), ...p(252, 428), 3, [200, 210, 228], 1);
  // Cap, knocked askew on the gable peak.
  const capC: Pt = [252, 420];
  const capA = ang - 0.3;
  poly(
    [
      rot(238, 412, capC[0], capC[1], capA),
      rot(266, 412, capC[0], capC[1], capA),
      rot(266, 428, capC[0], capC[1], capA),
      rot(238, 428, capC[0], capC[1], capA),
    ],
    MILK_BLUE,
    1,
  );
  // Blue label band.
  poly(
    [p(202, 540), p(302, 540), p(302, 596), p(202, 596)],
    MILK_BLUE,
    1,
  );
  circle(252, 568, 16, [255, 255, 255], 1);
  // Wide alarmed eyes.
  circle(232, 505, 11, [255, 255, 255], 1);
  circle(272, 505, 11, [255, 255, 255], 1);
  circle(234, 507, 5, INK, 1);
  circle(270, 507, 5, INK, 1);
  // Little "o" mouth.
  ellipse(252, 528, 6, 8, INK, 1);
}

// Pickle jar with two pickles peeking over the rim.
function drawPickleJar(): void {
  const jx = 732;
  const jy = 470;
  // Pickles behind the glass rim.
  rrect(752, 402, 34, 96, 17, PICKLE, 1);
  rrect(798, 416, 34, 84, 17, PICKLE, 1);
  circle(766, 440, 6, PICKLE_DARK, 1);
  circle(762, 468, 5, PICKLE_DARK, 1);
  circle(812, 452, 6, PICKLE_DARK, 1);
  circle(816, 478, 5, PICKLE_DARK, 1);
  // Eyes on the pickles.
  circle(762, 412, 8, [255, 255, 255], 1);
  circle(776, 412, 8, [255, 255, 255], 1);
  circle(763, 413, 3.5, INK, 1);
  circle(775, 413, 3.5, INK, 1);
  circle(808, 426, 8, [255, 255, 255], 1);
  circle(822, 426, 8, [255, 255, 255], 1);
  circle(809, 427, 3.5, INK, 1);
  circle(821, 427, 3.5, INK, 1);
  // Glass jar + lid.
  rrect(jx, jy, 120, 172, 18, JAR_GLASS, 0.4);
  rrect(jx, jy, 120, 172, 18, [255, 255, 255], 0.06);
  rrect(jx - 6, jy - 22, 132, 30, 8, [90, 110, 130], 1);
  // Brine line.
  rect(jx + 8, jy + 60, 104, 4, [255, 255, 255], 0.18);
}

// Open egg carton, three eggs peeking up with tiny eyes.
function drawEggs(): void {
  // Eggs first (behind the carton front).
  ellipse(202, 812, 27, 34, EGG, 1);
  ellipse(267, 806, 27, 34, EGG, 1);
  ellipse(332, 812, 27, 34, EGG, 1);
  // Tiny eyes.
  for (const ex of [194, 210, 259, 275, 324, 340]) {
    circle(ex, 800, 3, INK, 1);
  }
  // Carton front + lid leaning back.
  poly(
    [
      [158, 838],
      [376, 838],
      [366, 868],
      [168, 868],
    ],
    [150, 164, 196],
    1,
  );
  line(158, 838, 376, 838, 3, [120, 134, 168], 1);
  poly(
    [
      [168, 838],
      [200, 760],
      [216, 766],
      [196, 838],
    ],
    [120, 134, 168],
    1,
  );
}

// The ghost rising out of its tipped yogurt cup.
function drawGhostAndCup(): void {
  // Halo glow behind the ghost.
  radial(512, 440, 230, [200, 220, 255], 0.16, [200, 220, 255], 0);

  // Yogurt cup, tipped on its side under the ghost.
  const cupPts: Pt[] = [
    [448, 596],
    [576, 596],
    [566, 658],
    [458, 658],
  ];
  poly(cupPts, CUP, 1);
  poly(
    [
      [452, 612],
      [572, 612],
      [570, 634],
      [454, 634],
    ],
    CUP_BAND,
    1,
  );
  // Lid tossed aside + spoon.
  ellipse(620, 654, 34, 10, [235, 238, 244], 1);
  line(640, 592, 700, 640, 7, [210, 216, 228], 1);
  circle(700, 640, 9, [210, 216, 228], 1);
  // A little spilled puddle.
  ellipse(512, 662, 66, 9, [240, 244, 252], 0.5);
  // Crumbs on the shelf where the ghost rose.
  circle(420, 650, 4, [32, 38, 56], 1);
  circle(606, 652, 3, [32, 38, 56], 1);
  circle(636, 650, 4, [32, 38, 56], 1);

  // Ghost body: dome head + wavy hem.
  const hem: Pt[] = [];
  for (let x = 612; x >= 412; x -= 12) {
    const t = (612 - x) / 200;
    hem.push([x, 566 + 18 * Math.sin(t * Math.PI * 3)]);
  }
  poly(
    [
      [412, 380],
      [612, 380],
      [612, 566],
      ...hem,
      [412, 566],
    ],
    GHOST,
    1,
  );
  circle(512, 372, 100, GHOST, 1);
  // Stub arms reaching out.
  ellipse(408, 452, 26, 14, GHOST, 1);
  ellipse(616, 452, 26, 14, GHOST, 1);
  // Face: two tall dark eyes and a small "o" mouth.
  ellipse(470, 360, 15, 25, INK, 1);
  ellipse(554, 360, 15, 25, INK, 1);
  circle(474, 352, 5, [255, 255, 255], 1);
  circle(558, 352, 5, [255, 255, 255], 1);
  ellipse(512, 420, 13, 17, INK, 1);
}

// ---- PNG encode (written from scratch: filter 0, zlib, CRC32) ----

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(): Buffer {
  // Box-downsample the supersampled buffer to 1024x1024 RGB.
  const raw = Buffer.alloc(W * (1 + W * 3));
  for (let y = 0; y < W; y++) {
    const rowStart = y * (1 + W * 3);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * S + (x * SS + dx)) * 3;
          r += fb[i];
          g += fb[i + 1];
          b += fb[i + 2];
        }
      }
      const o = rowStart + 1 + x * 3;
      raw[o] = Math.round(r / (SS * SS));
      raw[o + 1] = Math.round(g / (SS * SS));
      raw[o + 2] = Math.round(b / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(W, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function main(): void {
  drawScene();
  const png = encodePng();
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.png", png);
  chmodSync("/output/entry.png", 0o644);
  console.log(`wrote /output/entry.png ${png.length} bytes (limit 1048576)`);
  if (png.length > 1048576) {
    throw new Error("entry.png exceeds the 1 MiB gate");
  }
}

main();
