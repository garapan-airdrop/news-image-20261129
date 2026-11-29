// The World Today — 29 November 2026
// A newspaper front page drawn from scratch in pure TypeScript (Node stdlib only).
// Renders one 1024x1024 PNG summing up the day's world news to entry.png.
// Deterministic: no network, no clock, no randomness — two runs write identical bytes.
//
// Stories (as reported on 29 November 2026):
//   1. Spain votes today — snap election, 38.7m voters, polls 09:00-20:00 CET,
//      first results ~22:30 CET, polls favour PP + Vox. No winner is claimed.
//   2. Netanyahu offers rival Eisenkot the first turn as PM in a unity government.
//   3. Myanmar air strikes hit a wedding in Moe Bye (21+ killed, incl. 5 children)
//      and a school in Magway (30+ killed), Saturday 28 Nov.
//   4. Blast at a school in Kunar, Afghanistan: 7-10 killed, 90-100+ wounded.
//   5. Thanksgiving storm in the US: hundreds of thousands still without power;
//      the 100th Macy's parade returns after a historic delay.
//   6. The UK's DWP confirms a cyberattack; pension and benefits systems offline.
//   7. The US military disables another vessel trying to breach the naval blockade
//      of Iranian ports in the Gulf of Oman.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------- PNG output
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
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePNG(width: number, height: number, rgb: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (1 + width * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const PIX = new Uint8Array(W * H * 3);

type RGB = [number, number, number];
const PAPER: RGB = [246, 241, 231];
const INK: RGB = [25, 25, 25];
const RED: RGB = [179, 39, 45];
const NAVY: RGB = [30, 42, 74];
const GOLD: RGB = [200, 155, 60];
const SLATE: RGB = [90, 90, 82];
const PANEL: RGB = [237, 230, 214];
const RULE: RGB = [201, 194, 178];
const ORANGE: RGB = [214, 106, 32];
const WHITE: RGB = [255, 255, 255];

function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    PIX[i * 3] = c[0];
    PIX[i * 3 + 1] = c[1];
    PIX[i * 3 + 2] = c[2];
  }
}

function setPixel(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  PIX[i] = c[0];
  PIX[i + 1] = c[1];
  PIX[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 3;
      PIX[i] = c[0];
      PIX[i + 1] = c[1];
      PIX[i + 2] = c[2];
    }
  }
}

function drawRect(x: number, y: number, w: number, h: number, c: RGB, t: number): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}

function drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB, t: number): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  const half = Math.floor(t / 2);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + (dx * s) / steps);
    const y = Math.round(y0 + (dy * s) / steps);
    fillRect(x - half, y - half, t, t, c);
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
  }
}

function drawCircle(cx: number, cy: number, r: number, c: RGB, t: number): void {
  for (let a = 0; a < 360; a += 1) {
    const rad = (a * Math.PI) / 180;
    fillRect(
      Math.round(cx + r * Math.cos(rad)) - Math.floor(t / 2),
      Math.round(cy + r * Math.sin(rad)) - Math.floor(t / 2),
      t,
      t,
      c,
    );
  }
}

function fillPolygon(points: [number, number][], c: RGB): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      fillRect(Math.ceil(xs[k]), y, Math.floor(xs[k + 1]) - Math.ceil(xs[k]) + 1, 1, c);
    }
  }
}

// ------------------------------------------------------------- 5x7 bitmap font
// Each glyph is 7 rows; each row is a 5-bit number, bit 4 = leftmost column.
// Text is rendered upper-case; unknown characters fall back to "?".
const GLYPHS: Record<string, number[]> = {
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01111],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b10101, 0b01010],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  "0": [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  "1": [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  "2": [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  "3": [0b11111, 0b00010, 0b00100, 0b00010, 0b00001, 0b10001, 0b01110],
  "4": [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  "5": [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  "6": [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  "7": [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  "8": [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  "9": [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 0b01100, 0b01100],
  ",": [0, 0, 0, 0, 0b01100, 0b00100, 0b01000],
  ":": [0, 0b01100, 0b01100, 0, 0b01100, 0b01100, 0],
  ";": [0, 0b01100, 0b01100, 0, 0b01100, 0b00100, 0b01000],
  "'": [0b00100, 0b00100, 0b01000, 0, 0, 0, 0],
  "-": [0, 0, 0, 0b01110, 0, 0, 0],
  "(": [0b00010, 0b00100, 0b01000, 0b01000, 0b01000, 0b00100, 0b00010],
  ")": [0b01000, 0b00100, 0b00010, 0b00010, 0b00010, 0b00100, 0b01000],
  "/": [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
  "!": [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0, 0b00100],
  "?": [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0, 0b00100],
  "%": [0b11001, 0b11010, 0b00010, 0b00100, 0b01000, 0b01011, 0b10011],
  "+": [0, 0b00100, 0b00100, 0b11111, 0b00100, 0b00100, 0],
  "&": [0b01100, 0b10010, 0b10100, 0b01000, 0b10101, 0b10010, 0b01101],
  "=": [0, 0, 0b11111, 0, 0b11111, 0, 0],
  '"': [0b01010, 0b01010, 0, 0, 0, 0, 0],
};

function glyphOf(ch: string): number[] {
  return GLYPHS[ch] ?? GLYPHS["?"];
}

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale; // no trailing advance after last char
}

function drawText(text: string, x: number, y: number, scale: number, c: RGB): void {
  const upper = text.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    const rows = glyphOf(upper[i]);
    const cx = x + i * 6 * scale;
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if ((rows[r] >> (4 - col)) & 1) {
          fillRect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
  }
}

function drawTextCentered(text: string, y: number, scale: number, c: RGB): void {
  drawText(text, Math.round((W - textWidth(text, scale)) / 2), y, scale, c);
}

// Greedy word wrap: returns lines that fit within maxWidth pixels at the scale.
function wrapText(text: string, maxWidth: number, scale: number): string[] {
  const words = text.toUpperCase().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const trial = line === "" ? word : line + " " + word;
    if (textWidth(trial, scale) <= maxWidth || line === "") {
      line = trial;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

function drawTextBlock(
  lines: string[],
  x: number,
  y: number,
  scale: number,
  c: RGB,
  lineGap: number,
): void {
  const lh = 7 * scale + lineGap;
  for (let i = 0; i < lines.length; i++) {
    drawText(lines[i], x, y + i * lh, scale, c);
  }
}

// ---------------------------------------------------------------- pictograms
// Each draws a small flat icon inside a 72x72 box whose top-left is (x, y).

function iconBallot(x: number, y: number): void {
  // Ballot box with a paper slip going in and a red check on it.
  fillRect(x + 14, y + 34, 44, 30, NAVY);
  fillRect(x + 14, y + 34, 44, 5, RED);
  fillRect(x + 26, y + 40, 20, 4, WHITE); // slot
  fillRect(x + 24, y + 8, 24, 26, WHITE);
  drawRect(x + 24, y + 8, 24, 26, NAVY, 2);
  drawLine(x + 28, y + 21, x + 33, y + 28, RED, 3);
  drawLine(x + 33, y + 28, x + 43, y + 13, RED, 3);
}

function iconRings(x: number, y: number): void {
  // Two interlocked rings: two sides coming together.
  drawCircle(x + 28, y + 36, 17, NAVY, 4);
  drawCircle(x + 44, y + 36, 17, RED, 4);
  fillCircle(x + 28, y + 36, 4, NAVY);
  fillCircle(x + 44, y + 36, 4, RED);
}

function iconBurst(x: number, y: number): void {
  // Starburst of an explosion.
  const cx = x + 36;
  const cy = y + 36;
  const pts: [number, number][] = [];
  const spikes = 10;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 32 : 15;
    const a = (i * Math.PI) / spikes - Math.PI / 2;
    pts.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  fillPolygon(pts, ORANGE);
  fillCircle(cx, cy, 11, RED);
  fillCircle(cx, cy, 6, GOLD);
}

function iconSchool(x: number, y: number): void {
  // Schoolhouse with a flag.
  fillPolygon(
    [
      [x + 8, y + 34],
      [x + 36, y + 14],
      [x + 64, y + 34],
    ],
    RED,
  );
  fillRect(x + 14, y + 34, 44, 28, NAVY);
  fillRect(x + 30, y + 46, 12, 16, WHITE);
  fillRect(x + 20, y + 40, 8, 8, GOLD);
  fillRect(x + 44, y + 40, 8, 8, GOLD);
  drawLine(x + 36, y + 14, x + 36, y + 4, INK, 2);
  fillPolygon(
    [
      [x + 36, y + 4],
      [x + 50, y + 8],
      [x + 36, y + 12],
    ],
    GOLD,
  );
}

function iconStorm(x: number, y: number): void {
  // Storm cloud with a lightning bolt.
  fillCircle(x + 24, y + 30, 13, SLATE);
  fillCircle(x + 40, y + 24, 16, SLATE);
  fillCircle(x + 52, y + 32, 12, SLATE);
  fillRect(x + 12, y + 30, 48, 12, SLATE);
  fillPolygon(
    [
      [x + 38, y + 38],
      [x + 28, y + 58],
      [x + 36, y + 58],
      [x + 32, y + 68],
      [x + 46, y + 48],
      [x + 38, y + 48],
    ],
    GOLD,
  );
}

function iconLock(x: number, y: number): void {
  // Padlock: a system locked down.
  drawCircle(x + 36, y + 26, 12, NAVY, 5);
  fillRect(x + 36 - 12, y + 26, 24, 14, PANEL);
  fillRect(x + 20, y + 34, 32, 28, NAVY);
  fillCircle(x + 36, y + 46, 5, GOLD);
  fillRect(x + 34, y + 46, 4, 10, GOLD);
}

function iconShip(x: number, y: number): void {
  // Ship stopped at a blockade: hull, mast and a red barrier line.
  fillPolygon(
    [
      [x + 10, y + 38],
      [x + 62, y + 38],
      [x + 54, y + 54],
      [x + 18, y + 54],
    ],
    NAVY,
  );
  drawLine(x + 36, y + 38, x + 36, y + 12, INK, 3);
  fillPolygon(
    [
      [x + 36, y + 12],
      [x + 52, y + 22],
      [x + 36, y + 22],
    ],
    RED,
  );
  fillRect(x + 22, y + 28, 10, 10, WHITE);
  fillRect(x + 48, y + 28, 10, 10, WHITE);
  drawLine(x + 8, y + 62, x + 26, y + 62, SLATE, 3);
  drawLine(x + 30, y + 66, x + 48, y + 66, SLATE, 3);
  drawLine(x + 52, y + 62, x + 64, y + 62, SLATE, 3);
}

// -------------------------------------------------------------------- layout
interface Story {
  kicker: string;
  headline: string;
  body: string;
  icon: (x: number, y: number) => void;
}

const HERO: Story = {
  kicker: "SPAIN",
  headline: "SPAIN VOTES TODAY",
  body: "SNAP ELECTION: 38.7M VOTERS, POLLS OPEN 09:00-20:00 CET. FIRST RESULTS EXPECTED ABOUT 22:30 CET. POLLS FAVOUR PP + VOX - NO WINNER YET.",
  icon: iconBallot,
};

const STORIES: Story[] = [
  {
    kicker: "ISRAEL",
    headline: "NETANYAHU OFFERS EISENKOT FIRST TURN AS PM",
    body: "ISRAELI PM PROPOSES UNITY GOVERNMENT; RIVAL WOULD LEAD FIRST.",
    icon: iconRings,
  },
  {
    kicker: "MYANMAR",
    headline: "MYANMAR STRIKES HIT WEDDING AND SCHOOL",
    body: "SAT 28 NOV: 21+ KILLED AT A WEDDING IN MOE BYE, 30+ AT A SCHOOL IN MAGWAY.",
    icon: iconBurst,
  },
  {
    kicker: "AFGHANISTAN",
    headline: "BLAST AT AFGHAN SCHOOL KILLS 7-10",
    body: "KUNAR: 90-100+ WOUNDED IN EXPLOSION AT SCHOOL.",
    icon: iconSchool,
  },
  {
    kicker: "UNITED STATES",
    headline: "THANKSGIVING STORM LEAVES THOUSANDS DARK",
    body: "HUNDREDS OF THOUSANDS STILL WITHOUT POWER; MACY'S 100TH PARADE BACK AFTER HISTORIC DELAY.",
    icon: iconStorm,
  },
  {
    kicker: "UNITED KINGDOM",
    headline: "UK PENSIONS OFFLINE AFTER CYBERATTACK",
    body: "DWP CONFIRMS CYBERATTACK; PENSION AND BENEFITS SYSTEMS OFFLINE.",
    icon: iconLock,
  },
  {
    kicker: "GULF OF OMAN",
    headline: "US DISABLES SHIP AT IRAN BLOCKADE",
    body: "VESSEL TRYING TO BREACH BLOCKADE OF IRANIAN PORTS STOPPED.",
    icon: iconShip,
  },
];

function drawMasthead(): void {
  fillRect(0, 0, W, 10, RED);
  drawTextCentered("THE WORLD TODAY", 30, 7, INK);
  drawTextCentered("SUNDAY, 29 NOVEMBER 2026", 96, 3, RED);
  fillRect(28, 126, W - 56, 3, INK);
  fillRect(28, 133, W - 56, 1, INK);
}

function drawHero(): void {
  const y = 152;
  fillRect(28, y, 148, 148, PANEL);
  drawRect(28, y, 148, 148, NAVY, 3);
  HERO.icon(28 + 38, y + 38);
  const tx = 200;
  drawText(HERO.kicker, tx, y + 4, 2, RED);
  drawText(HERO.headline, tx, y + 26, 5, INK);
  const bodyLines = wrapText(HERO.body, W - 28 - tx, 2);
  drawTextBlock(bodyLines, tx, y + 78, 2, INK, 5);
  fillRect(28, 322, W - 56, 2, RULE);
}

function drawStoryCell(s: Story, x: number, y: number, w: number): void {
  fillRect(x, y, 84, 84, PANEL);
  drawRect(x, y, 84, 84, NAVY, 2);
  s.icon(x + 6, y + 6);
  const tx = x + 100;
  const tw = w - 100;
  drawText(s.kicker, tx, y + 2, 2, RED);
  const headLines = wrapText(s.headline, tw, 3);
  drawTextBlock(headLines, tx, y + 22, 3, INK, 4);
  const bodyY = y + 22 + headLines.length * (7 * 3 + 4) + 6;
  const bodyLines = wrapText(s.body, tw, 2);
  drawTextBlock(bodyLines, tx, bodyY, 2, SLATE, 4);
}

function drawGrid(): void {
  const colX = [28, 528];
  const colW = 468;
  const rowY = [344, 536, 728];
  for (let i = 0; i < STORIES.length; i++) {
    drawStoryCell(STORIES[i], colX[i % 2], rowY[Math.floor(i / 2)], colW);
  }
  fillRect(512, 344, 2, 576, RULE);
  fillRect(28, 528, W - 56, 2, RULE);
  fillRect(28, 720, W - 56, 2, RULE);
}

function drawFooter(): void {
  fillRect(28, 938, W - 56, 2, INK);
  drawTextCentered("SOURCES: BBC, AP, REUTERS, AFP, NYT", 954, 2, SLATE);
  fillRect(0, 1014, W, 10, NAVY);
}

function main(): void {
  fillAll(PAPER);
  drawMasthead();
  drawHero();
  drawGrid();
  drawFooter();

  const outDir =
    process.env.MAKEFUN_OUTPUT_DIR ?? (fs.existsSync("/output") ? "/output" : "out");
  fs.mkdirSync(outDir, { recursive: true });
  const png = encodePNG(W, H, PIX);
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
  console.log(`wrote ${path.join(outDir, "entry.png")} (${png.length} bytes, ${W}x${H})`);
}

main();
