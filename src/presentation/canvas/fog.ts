import { fbm, smoothstep } from './noise';

/*
 * Мальований туман війни (як у «Богатирях»): маска розвіданих клітин розмивається,
 * край ламається шумом, а сам туман — темні хмари. Шар має половинну роздільність
 * світу й перемальовується лише тоді, коли змінюється розвідане.
 */

/** Пікселів маски на клітину. */
const FOG_RES = 4;

export interface FogPainter {
  /** Полотно туману розміром у половину світу (CSS-пікселі × 0.5). */
  readonly layer: HTMLCanvasElement;
  /** Масштаб шару відносно світу. */
  readonly scale: number;
  /** Перемальовує туман для рядка розвіданого («0»/«1»); без змін — нічого не робить. */
  update(explored: string): void;
}

export function createFogPainter(width: number, height: number, T: number): FogPainter {
  const mw = width * FOG_RES;
  const mh = height * FOG_RES;
  const scale = 0.5;

  const noise = new Float32Array(mw * mh);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) noise[y * mw + x] = fbm((x / FOG_RES) * 1.3, (y / FOG_RES) * 1.3 + 50, 3, 7) - 0.5;
  }

  // Хмари: темно-синя товща з світлішими клубами.
  const cw = width * 10;
  const ch = height * 10;
  const cloud = document.createElement('canvas');
  cloud.width = cw;
  cloud.height = ch;
  const cloudCtx = cloud.getContext('2d');
  if (cloudCtx) {
    const image = cloudCtx.createImageData(cw, ch);
    const d = image.data;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const k = smoothstep(0.35, 0.8, fbm((x / 10) * 0.9 + 3, (y / 10) * 0.9, 4, 11));
        const o = (y * cw + x) * 4;
        d[o] = 24 + 40 * k;
        d[o + 1] = 30 + 42 * k;
        d[o + 2] = 44 + 48 * k;
        d[o + 3] = 255;
      }
    }
    cloudCtx.putImageData(image, 0, 0);
  }

  const mask = document.createElement('canvas');
  mask.width = mw;
  mask.height = mh;
  const layer = document.createElement('canvas');
  layer.width = Math.round(width * T * scale);
  layer.height = Math.round(height * T * scale);
  let drawn: string | null = null;

  return {
    layer,
    scale,
    update(explored) {
      if (explored === drawn) return;
      const maskCtx = mask.getContext('2d');
      const ctx = layer.getContext('2d');
      if (!maskCtx || !ctx) return;
      let a = new Float32Array(mw * mh);
      let b = new Float32Array(mw * mh);
      for (let y = 0; y < mh; y++) {
        for (let x = 0; x < mw; x++) a[y * mw + x] = explored[Math.floor(y / FOG_RES) * width + Math.floor(x / FOG_RES)] === '1' ? 0 : 1;
      }
      // Три проходи розмиття 3 × 3 — м'який край.
      for (let pass = 0; pass < 3; pass++) {
        for (let y = 0; y < mh; y++) {
          for (let x = 0; x < mw; x++) {
            let sum = 0;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const xx = x + dx;
                const yy = y + dy;
                sum += xx < 0 || yy < 0 || xx >= mw || yy >= mh ? 1 : (a[yy * mw + xx] ?? 1);
              }
            }
            b[y * mw + x] = sum / 9;
          }
        }
        [a, b] = [b, a];
      }
      const image = maskCtx.createImageData(mw, mh);
      for (let i = 0; i < mw * mh; i++) image.data[i * 4 + 3] = 255 * smoothstep(0.3, 0.7, (a[i] ?? 1) + (noise[i] ?? 0) * 0.45);
      maskCtx.putImageData(image, 0, 0);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, layer.width, layer.height);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(mask, 0, 0, layer.width, layer.height);
      ctx.globalCompositeOperation = 'source-in';
      ctx.drawImage(cloud, 0, 0, layer.width, layer.height);
      ctx.globalCompositeOperation = 'source-over';
      drawn = explored;
    },
  };
}
