import type { TerrainType } from '../../domain/world/world';
import type { MapSpriteId } from '../assets';
import { fbm, hash, mixRgb, smoothstep, valueNoise, type Rgb } from './noise';
import type { DrawableImage, SpriteSheet } from './sprites';

/*
 * Мальована земля глобальної карти (стиль проєкту «Богатирі»): плавні переходи між
 * місцевостями, піщані береги, світлотінь пагорбів, звивисті дороги, мости, ліси з
 * кількох дерев на клітину. Малюється один раз у позаекранне полотно й кешується;
 * кадр лише копіює видиму частину (TECHNICAL_DESIGN.md §11).
 */

export interface TerrainInput {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly { readonly terrain: TerrainType; readonly road: boolean }[];
  /** Клітини з об'єктами чи поселеннями: на них декор не малюється. */
  readonly occupied: ReadonlySet<string>;
}

const PAL = {
  grass1: [100, 146, 60],
  grass2: [140, 178, 76],
  meadow: [192, 192, 98],
  forestFloor: [66, 108, 54],
  rock: [152, 140, 118],
  hill: [150, 152, 88],
  swamp1: [96, 106, 62],
  swamp2: [120, 118, 70],
  puddle: [50, 82, 78],
  sand: [224, 202, 142],
  shallow: [96, 172, 190],
  deep: [42, 102, 150],
  glint: [176, 224, 232],
  foam: [238, 246, 238],
} as const satisfies Record<string, Rgb>;

const INK = '#2b2219';

type FieldTest = (terrain: TerrainType) => number;

function fieldGrid(input: TerrainInput, test: FieldTest): Float32Array {
  const grid = new Float32Array(input.width * input.height);
  input.tiles.forEach((tile, i) => {
    grid[i] = test(tile.terrain);
  });
  return grid;
}

/** Плавна вибірка поля між центрами клітин. */
function sample(grid: Float32Array, w: number, h: number, u: number, v: number): number {
  const x = Math.max(0, Math.min(w - 1.001, u - 0.5));
  const y = Math.max(0, Math.min(h - 1.001, v - 0.5));
  const xi = x | 0;
  const yi = y | 0;
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = grid[yi * w + xi] ?? 0;
  const b = grid[yi * w + xi + 1] ?? 0;
  const c = grid[(yi + 1) * w + xi] ?? 0;
  const d = grid[(yi + 1) * w + xi + 1] ?? 0;
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function paintGround(input: TerrainInput, worldW: number, worldH: number): HTMLCanvasElement {
  const { width: w, height: h } = input;
  const scale = Math.min(1, Math.sqrt(1_100_000 / (worldW * worldH)));
  const iw = Math.round(worldW * scale);
  const ih = Math.round(worldH * scale);
  const water = fieldGrid(input, (t) => (t === 'water' || t === 'bridge' ? 1 : t === 'ford' ? 0.6 : 0));
  const swamp = fieldGrid(input, (t) => (t === 'swamp' ? 1 : 0));
  const mountain = fieldGrid(input, (t) => (t === 'mountain' ? 1 : 0));
  const forest = fieldGrid(input, (t) => (t === 'forest' ? 1 : 0));
  const hill = fieldGrid(input, (t) => (t === 'hill' ? 1 : 0));

  const n = iw * ih;
  const fields = new Float32Array(n * 5);
  const height = new Float32Array(n);
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      const u = ((x + 0.5) / iw) * w;
      const v = ((y + 0.5) / ih) * h;
      const wu = u + (fbm(u * 0.7, v * 0.7, 2) - 0.5) * 0.45;
      const wv = v + (fbm(u * 0.7 + 37.2, v * 0.7 + 11.7, 2) - 0.5) * 0.45;
      const i = y * iw + x;
      const fw = sample(water, w, h, wu, wv);
      const fs = sample(swamp, w, h, wu, wv);
      const fm = sample(mountain, w, h, wu, wv);
      const ff = sample(forest, w, h, u, v);
      const fh = sample(hill, w, h, wu, wv);
      fields.set([fw, fs, fm, ff, fh], i * 5);
      height[i] =
        smoothstep(0.3, 0.7, fm) * 1.1 + smoothstep(0.25, 0.75, fh) * 0.55 + ff * 0.15 - smoothstep(0.35, 0.6, fw) * 0.4 + fbm(u * 1.6, v * 1.6, 3) * 0.35;
    }
  }

  const image = new ImageData(iw, ih);
  const data = image.data;
  const pixelsPerTile = iw / w;
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      const u = ((x + 0.5) / iw) * w;
      const v = ((y + 0.5) / ih) * h;
      const i = y * iw + x;
      const fw = fields[i * 5] ?? 0;
      const fs = fields[i * 5 + 1] ?? 0;
      const fm = fields[i * 5 + 2] ?? 0;
      const ff = fields[i * 5 + 3] ?? 0;
      const fh = fields[i * 5 + 4] ?? 0;
      const n1 = fbm(u * 0.4, v * 0.4, 3);
      const n2 = valueNoise(u * 2.1 + 5, v * 2.1);
      const n3 = valueNoise(u * 9 + v * 4, v * 1.5 - u);

      let c = mixRgb(PAL.grass1, PAL.grass2, n1);
      c = mixRgb(c, PAL.meadow, smoothstep(0.62, 0.82, n2) * 0.55);
      c = mixRgb(c, PAL.forestFloor, smoothstep(0.2, 0.7, ff));
      c = mixRgb(c, PAL.hill, smoothstep(0.3, 0.7, fh) * 0.75);
      c = mixRgb(c, PAL.rock, smoothstep(0.3, 0.62, fm));
      const swampMix = smoothstep(0.36, 0.58, fs);
      if (swampMix > 0) {
        let sc = mixRgb(PAL.swamp1, PAL.swamp2, n2);
        sc = mixRgb(sc, PAL.puddle, smoothstep(0.56, 0.64, fbm(u * 1.9 + 9, v * 1.9, 2)) * 0.9);
        c = mixRgb(c, sc, swampMix);
      }
      if (fw > 0.28) {
        c = mixRgb(c, PAL.sand, smoothstep(0.28, 0.38, fw) * 0.85);
        const wet = smoothstep(0.43, 0.46, fw);
        if (wet > 0) {
          let wc = mixRgb(PAL.shallow, PAL.deep, smoothstep(0.46, 0.9, fw));
          wc = mixRgb(wc, PAL.glint, smoothstep(0.68, 0.76, valueNoise(u * 2.5 + v, v * 8)) * 0.3);
          wc = mixRgb(wc, PAL.foam, (1 - smoothstep(0.46, 0.52, fw)) * 0.75);
          c = mixRgb(c, wc, wet);
        }
      }
      const left = x > 0 ? i - 1 : i;
      const right = x < iw - 1 ? i + 1 : i;
      const up = y > 0 ? i - iw : i;
      const down = y < ih - 1 ? i + iw : i;
      const hx = (((height[right] ?? 0) - (height[left] ?? 0)) * pixelsPerTile) / 2;
      const hy = (((height[down] ?? 0) - (height[up] ?? 0)) * pixelsPerTile) / 2;
      const shade = Math.max(0.72, Math.min(1.28, 1 + (0.6 * hx + 0.8 * hy) * 0.18));
      const k = (0.95 + n3 * 0.1) * shade;
      const o = i * 4;
      data[o] = c[0] * k;
      data[o + 1] = c[1] * k;
      data[o + 2] = c[2] * k;
      data[o + 3] = 255;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = iw;
  canvas.height = ih;
  canvas.getContext('2d')?.putImageData(image, 0, 0);
  return canvas;
}

function grainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const image = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const value = 128 + (valueNoise(x * 0.3, y * 0.3) * 0.6 + hash(x + 999, y) * 0.4 - 0.5) * 140;
      const o = (y * 128 + x) * 4;
      image.data[o] = image.data[o + 1] = image.data[o + 2] = value;
      image.data[o + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
  return ctx.createPattern(canvas, 'repeat');
}

/** Розбиває дорожні клітини на ланцюжки між розвилками й кінцями (4-сусідство). */
function roadChains(input: TerrainInput): [number, number][][] {
  const { width: w, height: h } = input;
  const isRoad = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && (input.tiles[y * w + x]?.road ?? false);
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const degree = (x: number, y: number) => dirs.filter(([dx, dy]) => isRoad(x + dx, y + dy)).length;
  const visitedEdge = new Set<string>();
  const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const chains: [number, number][][] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isRoad(x, y) || degree(x, y) === 2) continue;
      for (const [dx, dy] of dirs) {
        if (!isRoad(x + dx, y + dy)) continue;
        const chain: [number, number][] = [[x, y]];
        let [px, py] = [x, y];
        let [cx, cy] = [x + dx, y + dy];
        if (visitedEdge.has(edgeKey(`${px},${py}`, `${cx},${cy}`))) continue;
        for (;;) {
          visitedEdge.add(edgeKey(`${px},${py}`, `${cx},${cy}`));
          chain.push([cx, cy]);
          if (degree(cx, cy) !== 2) break;
          const next = dirs.map(([ddx, ddy]) => [cx + ddx, cy + ddy] as [number, number]).find(([nx, ny]) => isRoad(nx, ny) && !(nx === px && ny === py));
          if (!next) break;
          [px, py, cx, cy] = [cx, cy, next[0], next[1]];
        }
        chains.push(chain);
      }
    }
  }
  return chains;
}

function paintRoads(ctx: CanvasRenderingContext2D, input: TerrainInput, T: number): void {
  const isBridge = (x: number, y: number) => input.tiles[y * input.width + x]?.terrain === 'bridge';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const chain of roadChains(input)) {
    const points = chain.map(([x, y], i) => {
      const jitter = i === 0 || i === chain.length - 1 || isBridge(x, y) ? 0 : 1;
      return [x * T + T / 2 + (hash(x, y, 61) - 0.5) * T * 0.22 * jitter, y * T + T / 2 + (hash(x, y, 62) - 0.5) * T * 0.22 * jitter] as const;
    });
    const path = () => {
      const first = points[0];
      if (!first) return;
      ctx.beginPath();
      ctx.moveTo(first[0], first[1]);
      for (let i = 1; i < points.length - 1; i++) {
        const p = points[i];
        const q = points[i + 1];
        if (!p || !q) continue;
        ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
      const last = points[points.length - 1];
      if (last) ctx.lineTo(last[0], last[1]);
    };
    path();
    ctx.strokeStyle = 'rgba(95,70,40,.55)';
    ctx.lineWidth = T * 0.44;
    ctx.stroke();
    path();
    ctx.strokeStyle = '#c8a36a';
    ctx.lineWidth = T * 0.34;
    ctx.stroke();
    path();
    ctx.strokeStyle = 'rgba(236,212,156,.6)';
    ctx.lineWidth = T * 0.1;
    ctx.setLineDash([T * 0.18, T * 0.24]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#94784f';
    for (const [x, y] of chain) {
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.arc(x * T + T * (0.3 + hash(x, y, 63 + k) * 0.4), y * T + T * (0.3 + hash(x, y, 65 + k) * 0.4), T * 0.025, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function paintBridges(ctx: CanvasRenderingContext2D, input: TerrainInput, T: number): void {
  const runs: { y: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < input.height; y++) {
    for (let x = 0; x < input.width; x++) {
      if (input.tiles[y * input.width + x]?.terrain !== 'bridge') continue;
      const run = runs[runs.length - 1];
      if (run && run.y === y && run.x1 === x - 1) run.x1 = x;
      else runs.push({ y, x0: x, x1: x });
    }
  }
  for (const run of runs) {
    const x0 = run.x0 * T - T * 0.25;
    const x1 = (run.x1 + 1) * T + T * 0.25;
    const cy = run.y * T + T / 2;
    const hh = T * 0.22;
    const mid = (x0 + x1) / 2;
    const arch = T * 0.14;
    ctx.fillStyle = 'rgba(10,30,40,.35)';
    ctx.fillRect(x0 + T * 0.06, cy + hh, x1 - x0, T * 0.14);
    ctx.beginPath();
    ctx.moveTo(x0, cy - hh);
    ctx.quadraticCurveTo(mid, cy - hh - arch, x1, cy - hh);
    ctx.lineTo(x1, cy + hh);
    ctx.quadraticCurveTo(mid, cy + hh - arch, x0, cy + hh);
    ctx.closePath();
    ctx.fillStyle = '#a8743f';
    ctx.fill();
    ctx.strokeStyle = '#4a2f18';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const planks = Math.round((x1 - x0) / (T * 0.16));
    ctx.strokeStyle = '#6e4724';
    ctx.lineWidth = 1;
    for (let i = 1; i < planks; i++) {
      const t = i / planks;
      const px = x0 + (x1 - x0) * t;
      const a = (4 * t * (1 - t) * arch) / 2;
      ctx.beginPath();
      ctx.moveTo(px, cy - hh - a);
      ctx.lineTo(px, cy + hh - a);
      ctx.stroke();
    }
    for (const side of [-1, 1]) {
      const ry = side < 0 ? cy - hh - T * 0.1 : cy + hh - T * 0.03;
      ctx.strokeStyle = '#4f3219';
      ctx.lineWidth = T * 0.05;
      ctx.beginPath();
      ctx.moveTo(x0, ry);
      ctx.quadraticCurveTo(mid, ry - arch, x1, ry);
      ctx.stroke();
      ctx.fillStyle = '#4f3219';
      const posts = Math.max(3, Math.round((x1 - x0) / (T * 0.5)));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts;
        const px = x0 + (x1 - x0) * t;
        const a = (4 * t * (1 - t) * arch) / 2;
        ctx.fillRect(px - T * 0.03, ry - a, T * 0.06, T * 0.12);
      }
    }
  }
}

function paintFords(ctx: CanvasRenderingContext2D, input: TerrainInput, T: number): void {
  for (let y = 0; y < input.height; y++) {
    for (let x = 0; x < input.width; x++) {
      if (input.tiles[y * input.width + x]?.terrain !== 'ford') continue;
      for (let k = 0; k < 5; k++) {
        const sx = x * T + T * (0.12 + k * 0.19);
        const sy = y * T + T * (0.42 + (hash(x, y, 200 + k) - 0.5) * 0.3);
        const r = T * (0.07 + hash(x, y, 210 + k) * 0.03);
        ctx.fillStyle = 'rgba(20,40,40,.3)';
        ctx.beginPath();
        ctx.ellipse(sx + r * 0.2, sy + r * 0.35, r * 1.2, r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a49d8a';
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 1.15, r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4a4740';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
}

/* ---------- Декор ---------- */

function pick(sprites: SpriteSheet, id: MapSpriteId, x: number, y: number, salt: number): DrawableImage | undefined {
  const set = sprites.get(id);
  if (!set || set.length === 0) return undefined;
  return set[Math.floor(hash(x, y, salt) * set.length)] ?? set[0];
}

function drawImageBottom(ctx: CanvasRenderingContext2D, image: DrawableImage, cx: number, bottom: number, height: number, flip: boolean): void {
  const width = (image.width * height) / image.height;
  ctx.save();
  ctx.translate(cx, bottom);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(image, -width / 2, -height, width, height);
  ctx.restore();
}

function treeShadow(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = 'rgba(25,35,15,.3)';
  ctx.beginPath();
  ctx.ellipse(x + s * 0.16, y + s * 0.02, s * 0.34, s * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPineFallback(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = '#5a3d22';
  ctx.fillRect(x - s * 0.05, y - s * 0.18, s * 0.1, s * 0.2);
  for (let i = 0; i < 3; i++) {
    const w = s * (0.36 - i * 0.07);
    const by = y - s * (0.14 + i * 0.27);
    ctx.beginPath();
    ctx.moveTo(x - w, by);
    ctx.lineTo(x, by - s * 0.42);
    ctx.lineTo(x + w, by);
    ctx.closePath();
    ctx.fillStyle = '#2f6040';
    ctx.fill();
    ctx.strokeStyle = '#1b3324';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawTree(ctx: CanvasRenderingContext2D, sprites: SpriteSheet, x: number, y: number, s: number, pine: boolean, hx: number, hy: number, k: number): void {
  treeShadow(ctx, x, y, s);
  const ids: MapSpriteId[] = pine ? ['pine_1', 'pine_2'] : ['oak_1', 'oak_2'];
  const id = ids[Math.floor(hash(hx, hy, 290 + k) * ids.length)] ?? ids[0] ?? 'pine_1';
  const image = pick(sprites, id, hx, hy, 300 + k);
  if (!image) {
    drawPineFallback(ctx, x, y, s);
    return;
  }
  const height = s * (pine ? 1.3 : 1.05) * (0.9 + hash(hx, hy, 500 + k) * 0.2);
  drawImageBottom(ctx, image, x, y + s * 0.04, height, hash(hx, hy, 400 + k) < 0.5);
}

function drawStone(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = 'rgba(25,30,15,.3)';
  ctx.beginPath();
  ctx.ellipse(x + s * 0.05, y + s * 0.03, s * 0.16, s * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.04, s * 0.13, s * 0.08, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9c9a90';
  ctx.fill();
  ctx.strokeStyle = '#4a4740';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#c4c2b8';
  ctx.beginPath();
  ctx.ellipse(x - s * 0.04, y - s * 0.07, s * 0.05, s * 0.025, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLily(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = '#4f8a46';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.ellipse(x, y, s * 0.09, s * 0.05, 0, 0.4, Math.PI * 2 - 0.1);
  ctx.closePath();
  ctx.fill();
  if (hash(Math.round(x), Math.round(y), 5) < 0.4) {
    ctx.fillStyle = '#f2c6d8';
    ctx.beginPath();
    ctx.arc(x - s * 0.02, y - s * 0.01, s * 0.025, 0, Math.PI * 2);
    ctx.fill();
  }
}

const FLOWER_COLORS = ['#f4f0e0', '#f3d35a', '#e98bb0', '#a7c7ee'];

function paintDecoration(ctx: CanvasRenderingContext2D, input: TerrainInput, T: number, sprites: SpriteSheet): void {
  const { width: w, height: h } = input;
  const terrainAt = (x: number, y: number) => input.tiles[y * w + x]?.terrain;
  const nearObject = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (input.occupied.has(`${x + dx},${y + dy}`)) return true;
    return false;
  };
  const items: { y: number; draw: () => void }[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = input.tiles[y * w + x];
      if (!tile || input.occupied.has(`${x},${y}`)) continue;
      const px = x * T;
      const py = y * T;
      const onRoad = tile.road;

      if (tile.terrain === 'mountain') {
        const inner = x > 0 && y > 0 && x < w - 1 && y < h - 1 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx = 0, dy = 0]) => terrainAt(x + dx, y + dy) === 'mountain');
        const count = hash(x, y, 3) < 0.45 ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const sx = px + T * (count === 1 ? 0.5 : 0.28 + k * 0.46) + (hash(x, y, 10 + k) - 0.5) * T * 0.2;
          const by = py + T * (0.9 + hash(x, y, 20 + k) * 0.15);
          const size = T * (1.25 + hash(x, y, 30 + k) * 0.6) * (inner ? 1.25 : 1);
          const ids: MapSpriteId[] = ['mountain_big', 'mountain_twin', 'mountain_small'];
          const id = ids[Math.floor(hash(x, y, 600 + k) * ids.length)] ?? 'mountain_big';
          const image = pick(sprites, id, x, y, 620 + k);
          items.push({
            y: by,
            draw: () => {
              if (image) {
                const width = size * 1.15;
                drawImageBottom(ctx, image, sx, by, (image.height * width) / image.width, hash(x, y, 610 + k) < 0.5);
              } else {
                ctx.fillStyle = '#8b8d86';
                ctx.beginPath();
                ctx.moveTo(sx - size / 2, by);
                ctx.lineTo(sx, by - size * 0.8);
                ctx.lineTo(sx + size / 2, by);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = INK;
                ctx.stroke();
              }
            },
          });
        }
      } else if (tile.terrain === 'forest' && !onRoad) {
        for (const [ax, ay] of [[0.27, 0.42], [0.72, 0.36], [0.45, 0.74], [0.82, 0.82]] as const) {
          const salt = Math.round(ax * 100 + ay * 10);
          const tx = px + T * (ax + (hash(x, y, salt) - 0.5) * 0.18);
          const ty = py + T * (ay + (hash(x, y, salt + 1) - 0.5) * 0.12);
          const s = T * (0.62 + hash(x, y, salt + 2) * 0.22);
          const pine = hash(x, y, salt + 3) < 0.55;
          items.push({ y: ty, draw: () => drawTree(ctx, sprites, tx, ty, s, pine, x, y, salt) });
        }
      } else if (tile.terrain === 'hill' && !onRoad) {
        // Пагорби вже підняті світлотінню землі; спрайти — лише на частині клітин і
        // з різним зсувом і розміром, щоб не утворювати рівних рядів.
        const r = hash(x, y, 700);
        if (r < 0.42) {
          const image = pick(sprites, 'hill', x, y, 708);
          const by = py + T * (0.7 + hash(x, y, 701) * 0.35);
          const cx = px + T * (0.5 + (hash(x, y, 702) - 0.5) * 0.6);
          const size = T * (0.55 + hash(x, y, 703) * 0.45);
          items.push({
            y: by,
            draw: () => {
              if (image) drawImageBottom(ctx, image, cx, by, size, hash(x, y, 709) < 0.5);
            },
          });
        } else if (r < 0.55) {
          const bx = px + T * (0.15 + hash(x, y, 705) * 0.7);
          const bushY = py + T * (0.35 + hash(x, y, 706) * 0.5);
          items.push({ y: bushY, draw: () => drawTree(ctx, sprites, bx, bushY, T * 0.5, hash(x, y, 710) < 0.6, x, y, 707) });
        } else if (r < 0.7 && !nearObject(x, y)) {
          const sx = px + T * (0.2 + hash(x, y, 711) * 0.6);
          const sy = py + T * (0.35 + hash(x, y, 712) * 0.5);
          items.push({ y: sy, draw: () => drawStone(ctx, sx, sy, T * 1.2) });
        }
      } else if (tile.terrain === 'plain' && !onRoad) {
        if (hash(x, y, 70) < 0.4) {
          ctx.fillStyle = FLOWER_COLORS[Math.floor(hash(x, y, 71) * FLOWER_COLORS.length)] ?? '#f4f0e0';
          for (let k = 0; k < 4; k++) {
            ctx.beginPath();
            ctx.arc(px + T * (0.15 + hash(x, y, 72 + k) * 0.7), py + T * (0.15 + hash(x, y, 80 + k) * 0.7), T * 0.03, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (!nearObject(x, y)) {
          const r = hash(x, y, 90);
          const dx = px + T * (0.2 + hash(x, y, 91) * 0.6);
          const dy = py + T * (0.35 + hash(x, y, 92) * 0.55);
          if (r < 0.06) {
            const image = pick(sprites, 'bush', x, y, 95);
            items.push({
              y: dy,
              draw: () => {
                treeShadow(ctx, dx, dy, T * 0.7);
                if (image) drawImageBottom(ctx, image, dx, dy + T * 0.03, T * 0.42, hash(x, y, 96) < 0.5);
              },
            });
          } else if (r < 0.11) {
            items.push({ y: dy, draw: () => drawStone(ctx, dx, dy, T) });
          }
        }
      } else if (tile.terrain === 'swamp' && !onRoad) {
        for (let k = 0; k < 2; k++) {
          if (hash(x, y, 100 + k) < 0.55) drawLily(ctx, px + T * (0.2 + hash(x, y, 110 + k) * 0.6), py + T * (0.2 + hash(x, y, 120 + k) * 0.6), T);
        }
        for (let k = 0; k < 2; k++) {
          if (hash(x, y, 130 + k) >= 0.6) continue;
          const rx = px + T * (0.15 + hash(x, y, 140 + k) * 0.7);
          const ry = py + T * (0.4 + hash(x, y, 150 + k) * 0.5);
          const image = pick(sprites, 'reeds', x, y, 160 + k);
          items.push({
            y: ry,
            draw: () => {
              if (image) {
                drawImageBottom(ctx, image, rx, ry + T * 0.02, T * 0.36, hash(x, y, 170 + k) < 0.5);
              } else {
                ctx.strokeStyle = '#6f8236';
                ctx.lineWidth = 1.3;
                for (let i = -1; i <= 1; i++) {
                  ctx.beginPath();
                  ctx.moveTo(rx + i * T * 0.05, ry);
                  ctx.lineTo(rx + i * T * 0.1, ry - T * 0.28);
                  ctx.stroke();
                }
              }
            },
          });
        }
      }
    }
  }
  items.sort((a, b) => a.y - b.y).forEach((item) => item.draw());
}

/**
 * Будує позаекранне полотно з усією нерухомою частиною карти.
 * Повертає полотно розміром width·T × height·T (з урахуванням щільності пікселів).
 */
export function paintTerrain(input: TerrainInput, T: number, sprites: SpriteSheet): { canvas: HTMLCanvasElement; pixelRatio: number } {
  const worldW = input.width * T;
  const worldH = input.height * T;
  const pixelRatio = Math.max(1, Math.min(window.devicePixelRatio || 1, Math.sqrt(9e6 / (worldW * worldH))));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(worldW * pixelRatio);
  canvas.height = Math.round(worldH * pixelRatio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, pixelRatio };
  ctx.scale(pixelRatio, pixelRatio);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.drawImage(paintGround(input, worldW, worldH), 0, 0, worldW, worldH);
  const grain = grainPattern(ctx);
  if (grain) {
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, worldW, worldH);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  paintRoads(ctx, input, T);
  paintBridges(ctx, input, T);
  paintFords(ctx, input, T);
  paintDecoration(ctx, input, T, sprites);
  // Тепле вечірнє світло поверх усього.
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = 'rgba(255,205,140,0.35)';
  ctx.fillRect(0, 0, worldW, worldH);
  ctx.globalCompositeOperation = 'source-over';
  return { canvas, pixelRatio };
}
