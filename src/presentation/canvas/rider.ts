/*
 * Вершник із прапором — фігура героя на глобальній карті (перенесено з «Богатирів»).
 * Малюється кодом: ноги коня ходять під час руху, прапор має, під копитами пульсує кільце.
 */

const INK = '#2b2219';

interface RiderPalette {
  readonly horse: string;
  readonly horseFar: string;
  readonly mane: string;
  readonly cloth: string;
  readonly banner: string;
  readonly emblem: string;
  readonly armor: string;
  readonly limb: string;
  readonly helm: string;
  readonly plume: string;
  readonly ring: string;
}

const PALETTES: Record<'player' | 'enemy', RiderPalette> = {
  player: {
    horse: '#f1ebdd', horseFar: '#c9bea8', mane: '#a49a85', cloth: '#3c6fd8', banner: '#3c6fd8', emblem: '#e0ad4f',
    armor: '#c9d0d8', limb: '#b9c2cc', helm: '#d5dbe2', plume: '#c8442f', ring: '#f3d58c',
  },
  enemy: {
    horse: '#6b5240', horseFar: '#4a382c', mane: '#2e231b', cloth: '#9c4424', banner: '#b8562e', emblem: '#e8c35a',
    armor: '#7a7468', limb: '#666157', helm: '#857e70', plume: '#6f8f2a', ring: '#b8562e',
  },
};

export interface RiderPose {
  /** Центр клітини по x і точка, де стоять копита, по y (CSS-пікселі світу). */
  readonly x: number;
  readonly y: number;
  readonly T: number;
  /** 1 — дивиться праворуч, −1 — ліворуч. */
  readonly face: 1 | -1;
  readonly moving: boolean;
  /** Час для анімації (мс). */
  readonly time: number;
  readonly side: 'player' | 'enemy';
  /** Без анімації (prefers-reduced-motion). */
  readonly still: boolean;
}

/** Вершник із пульсуючим кільцем під копитами — видно, де саме стоїть герой. */
export function drawHeroFigure(g: CanvasRenderingContext2D, pose: RiderPose): void {
  const { x, y, T, time, still, side } = pose;
  const P = PALETTES[side];
  const s = T * 1.2;
  const bob = pose.moving && !still ? Math.abs(Math.sin(time / 90)) * T * 0.04 : 0;

  const pulse = still ? 0 : Math.sin(time / 260) * 0.04;
  g.beginPath();
  g.ellipse(x, y - T * 0.02, s * (0.42 + pulse), T * (0.16 + pulse * 0.4), 0, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(20,16,10,.55)';
  g.lineWidth = T * 0.09;
  g.stroke();
  g.strokeStyle = P.ring;
  g.lineWidth = T * 0.045;
  g.stroke();

  drawRider(g, x, y - T * 0.02 - bob, s, pose.face, time, pose.moving && !still, P, still);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawRider(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  face: 1 | -1,
  t: number,
  moving: boolean,
  P: RiderPalette,
  still: boolean,
): void {
  const U = s * 0.5;
  const ink = INK;
  g.save();
  g.translate(x, y);
  g.scale(face, 1);
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // Тінь.
  g.fillStyle = 'rgba(20,25,10,.35)';
  g.beginPath();
  g.ellipse(0.05 * U, 0, 0.9 * U, 0.17 * U, 0, 0, Math.PI * 2);
  g.fill();

  const sw = moving ? Math.sin(t / 70) : 0;
  const leg = (lx: number, phase: number, far: boolean) => {
    const a = sw * 0.45 * phase;
    const kx = lx + Math.sin(a) * 0.12 * U;
    const fx = lx + Math.sin(a) * 0.3 * U;
    g.strokeStyle = ink;
    g.lineWidth = 0.17 * U;
    g.beginPath();
    g.moveTo(lx, -0.85 * U);
    g.lineTo(kx, -0.45 * U);
    g.lineTo(fx, -0.06 * U);
    g.stroke();
    g.strokeStyle = far ? P.horseFar : P.horse;
    g.lineWidth = 0.12 * U;
    g.stroke();
    g.fillStyle = ink;
    g.beginPath();
    g.ellipse(fx + 0.02 * U, -0.03 * U, 0.08 * U, 0.05 * U, 0, 0, Math.PI * 2);
    g.fill();
  };
  leg(-0.3 * U, 1, true);
  leg(0.44 * U, -1, true);

  // Хвіст.
  g.strokeStyle = ink;
  g.lineWidth = 0.16 * U;
  g.beginPath();
  g.moveTo(-0.6 * U, -1.15 * U);
  g.quadraticCurveTo(-0.98 * U, -0.98 * U, -0.84 * U, -0.48 * U + sw * 0.04 * U);
  g.stroke();
  g.strokeStyle = P.mane;
  g.lineWidth = 0.11 * U;
  g.stroke();

  // Тулуб і шия коня.
  g.beginPath();
  g.ellipse(0, -1.05 * U, 0.66 * U, 0.3 * U, 0, 0, Math.PI * 2);
  g.fillStyle = P.horse;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.3;
  g.stroke();
  g.beginPath();
  g.moveTo(0.36 * U, -1.24 * U);
  g.quadraticCurveTo(0.52 * U, -1.6 * U, 0.7 * U, -1.84 * U);
  g.lineTo(0.9 * U, -1.72 * U);
  g.quadraticCurveTo(0.72 * U, -1.4 * U, 0.62 * U, -0.98 * U);
  g.closePath();
  g.fillStyle = P.horse;
  g.fill();
  g.stroke();

  // Голова, вухо, грива, око.
  g.save();
  g.translate(0.9 * U, -1.62 * U);
  g.rotate(0.8);
  g.beginPath();
  g.ellipse(0, 0, 0.26 * U, 0.12 * U, 0, 0, Math.PI * 2);
  g.fillStyle = P.horse;
  g.fill();
  g.stroke();
  g.restore();
  g.fillStyle = P.horse;
  g.beginPath();
  g.moveTo(0.7 * U, -1.82 * U);
  g.lineTo(0.72 * U, -2.02 * U);
  g.lineTo(0.82 * U, -1.84 * U);
  g.closePath();
  g.fill();
  g.stroke();
  g.strokeStyle = P.mane;
  g.lineWidth = 0.09 * U;
  g.beginPath();
  g.moveTo(0.4 * U, -1.32 * U);
  g.quadraticCurveTo(0.5 * U, -1.65 * U, 0.68 * U, -1.86 * U);
  g.stroke();
  g.fillStyle = ink;
  g.beginPath();
  g.arc(0.86 * U, -1.72 * U, 0.03 * U, 0, Math.PI * 2);
  g.fill();

  leg(-0.42 * U, -1, false);
  leg(0.54 * U, 1, false);

  // Попона з фестонами й сонцем-гербом.
  g.beginPath();
  g.moveTo(-0.62 * U, -1.16 * U);
  g.quadraticCurveTo(0, -1.42 * U, 0.52 * U, -1.2 * U);
  g.lineTo(0.52 * U, -0.8 * U);
  let xx = 0.52 * U;
  while (xx > -0.6 * U) {
    const nx = Math.max(-0.62 * U, xx - 0.228 * U);
    g.quadraticCurveTo((xx + nx) / 2, -0.66 * U, nx, -0.8 * U);
    xx = nx;
  }
  g.closePath();
  g.fillStyle = P.cloth;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.2;
  g.stroke();
  g.strokeStyle = P.emblem;
  g.lineWidth = 0.05 * U;
  g.beginPath();
  g.moveTo(-0.6 * U, -0.88 * U);
  g.lineTo(0.5 * U, -0.88 * U);
  g.stroke();
  g.fillStyle = P.emblem;
  g.beginPath();
  g.arc(-0.12 * U, -1.05 * U, 0.09 * U, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 0.03 * U;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.beginPath();
    g.moveTo(-0.12 * U + Math.cos(a) * 0.12 * U, -1.05 * U + Math.sin(a) * 0.12 * U);
    g.lineTo(-0.12 * U + Math.cos(a) * 0.17 * U, -1.05 * U + Math.sin(a) * 0.17 * U);
    g.stroke();
  }

  // Древко й прапор, що має.
  const wv = still ? 0 : Math.sin(t / 260) * 0.06 * U;
  const wv2 = still ? 0 : Math.sin(t / 260 + 1.4) * 0.07 * U;
  g.strokeStyle = ink;
  g.lineWidth = 0.1 * U;
  g.beginPath();
  g.moveTo(0.34 * U, -1.1 * U);
  g.lineTo(0.16 * U, -3.05 * U);
  g.stroke();
  g.strokeStyle = '#7a5230';
  g.lineWidth = 0.06 * U;
  g.stroke();
  g.beginPath();
  g.moveTo(0.16 * U, -3.0 * U);
  g.quadraticCurveTo(-0.3 * U, -3.08 * U + wv, -0.75 * U, -2.94 * U + wv2);
  g.lineTo(-0.55 * U, -2.72 * U + wv);
  g.lineTo(-0.78 * U, -2.48 * U + wv2);
  g.quadraticCurveTo(-0.3 * U, -2.58 * U + wv, 0.19 * U, -2.5 * U);
  g.closePath();
  g.fillStyle = P.banner;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.2;
  g.stroke();
  g.fillStyle = P.emblem;
  g.beginPath();
  g.arc(-0.2 * U, -2.76 * U + wv * 0.8, 0.09 * U, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#e0ad4f';
  g.beginPath();
  g.arc(0.16 * U, -3.07 * U, 0.06 * U, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1;
  g.stroke();

  // Нога вершника.
  g.strokeStyle = ink;
  g.lineWidth = 0.18 * U;
  g.beginPath();
  g.moveTo(0, -1.3 * U);
  g.lineTo(0.17 * U, -1.02 * U);
  g.lineTo(0.11 * U, -0.8 * U);
  g.stroke();
  g.strokeStyle = P.limb;
  g.lineWidth = 0.13 * U;
  g.stroke();
  g.fillStyle = ink;
  g.beginPath();
  g.ellipse(0.16 * U, -0.78 * U, 0.09 * U, 0.05 * U, 0, 0, Math.PI * 2);
  g.fill();

  // Тулуб у латах із хрестом.
  roundRect(g, -0.17 * U, -1.92 * U, 0.34 * U, 0.66 * U, 0.1 * U);
  g.fillStyle = P.armor;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.3;
  g.stroke();
  roundRect(g, -0.1 * U, -1.84 * U, 0.2 * U, 0.6 * U, 0.04 * U);
  g.fillStyle = P.cloth;
  g.fill();
  g.fillStyle = P.emblem;
  g.fillRect(-0.025 * U, -1.76 * U, 0.05 * U, 0.3 * U);
  g.fillRect(-0.08 * U, -1.66 * U, 0.16 * U, 0.05 * U);

  // Рука.
  g.strokeStyle = ink;
  g.lineWidth = 0.15 * U;
  g.beginPath();
  g.moveTo(0.08 * U, -1.78 * U);
  g.lineTo(0.3 * U, -1.5 * U);
  g.lineTo(0.3 * U, -1.42 * U);
  g.stroke();
  g.strokeStyle = P.limb;
  g.lineWidth = 0.1 * U;
  g.stroke();

  // Щит.
  g.beginPath();
  g.moveTo(-0.32 * U, -1.66 * U);
  g.lineTo(0, -1.66 * U);
  g.lineTo(0, -1.38 * U);
  g.quadraticCurveTo(-0.02 * U, -1.18 * U, -0.16 * U, -1.1 * U);
  g.quadraticCurveTo(-0.3 * U, -1.18 * U, -0.32 * U, -1.38 * U);
  g.closePath();
  g.fillStyle = P.cloth;
  g.fill();
  g.strokeStyle = P.emblem;
  g.lineWidth = 0.05 * U;
  g.stroke();
  g.strokeStyle = ink;
  g.lineWidth = 1.1;
  g.stroke();
  g.fillStyle = P.emblem;
  g.beginPath();
  g.arc(-0.16 * U, -1.42 * U, 0.06 * U, 0, Math.PI * 2);
  g.fill();

  // Шолом із пером.
  g.beginPath();
  g.moveTo(-0.15 * U, -1.9 * U);
  g.lineTo(-0.15 * U, -2.06 * U);
  g.quadraticCurveTo(-0.14 * U, -2.24 * U, 0.02 * U, -2.25 * U);
  g.quadraticCurveTo(0.18 * U, -2.24 * U, 0.19 * U, -2.06 * U);
  g.lineTo(0.19 * U, -1.9 * U);
  g.closePath();
  g.fillStyle = P.helm;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.3;
  g.stroke();
  g.fillStyle = ink;
  g.fillRect(-0.02 * U, -2.08 * U, 0.2 * U, 0.04 * U);
  g.strokeStyle = P.plume;
  g.lineWidth = 0.08 * U;
  g.beginPath();
  g.moveTo(0.02 * U, -2.25 * U);
  g.quadraticCurveTo(-0.15 * U, -2.45 * U, -0.38 * U, -2.3 * U);
  g.stroke();

  g.restore();
}
