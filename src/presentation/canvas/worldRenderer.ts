import type { Allegiance, WorldView } from '../../application/queries/worldView';
import type { GridPosition } from '../../domain/shared/schema';
import type { MapSpriteId } from '../assets';
import type { FogPainter } from './fog';
import { drawHeroFigure } from './rider';
import type { DrawableImage, SpriteSheet } from './sprites';

/*
 * Кадр глобальної карти (TECHNICAL_DESIGN.md §11): копіює видиму частину
 * мальованої землі й малює поверх рухоме — досяжні клітини, шлях, об'єкти, армії.
 * Отримує read-only модель і нічого не змінює; ввід обробляє MapPanel.
 */

export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly viewW: number;
  readonly viewH: number;
}

/** Розмір клітини в CSS-пікселях: на вузьких екранах трохи менший (як у «Богатирях»). */
export function tileSizeFor(viewportWidth: number): number {
  return viewportWidth < 700 ? 46 : 56;
}

/** Камера не виходить за межі карти; якщо карта менша за вікно — центрується. */
export function clampCamera(camera: Camera, worldW: number, worldH: number): Camera {
  const x = worldW <= camera.viewW ? (worldW - camera.viewW) / 2 : Math.max(0, Math.min(worldW - camera.viewW, camera.x));
  const y = worldH <= camera.viewH ? (worldH - camera.viewH) / 2 : Math.max(0, Math.min(worldH - camera.viewH, camera.y));
  return { ...camera, x, y };
}

/** Камера з центром на клітині. */
export function cameraCenteredOn(camera: Camera, cell: GridPosition, T: number, worldW: number, worldH: number): Camera {
  return clampCamera({ ...camera, x: cell.x * T + T / 2 - camera.viewW / 2, y: cell.y * T + T / 2 - camera.viewH / 2 }, worldW, worldH);
}

/** Зсуває камеру, щоб клітина лишалася у видимій зоні з відступом (слідування за героєм). */
export function cameraFollowing(camera: Camera, cell: GridPosition, T: number, worldW: number, worldH: number): Camera {
  const px = cell.x * T + T / 2;
  const py = cell.y * T + T / 2;
  const mx = Math.min(T * 5, camera.viewW * 0.3);
  const my = Math.min(T * 4, camera.viewH * 0.3);
  let { x, y } = camera;
  if (px < x + mx) x = px - mx;
  else if (px > x + camera.viewW - mx) x = px - camera.viewW + mx;
  if (py < y + my) y = py - my;
  else if (py > y + camera.viewH - my) y = py - camera.viewH + my;
  return clampCamera({ ...camera, x, y }, worldW, worldH);
}

/** Клітина під точкою полотна (у CSS-пікселях); null — поза картою. */
export function cellAtScreen(camera: Camera, T: number, view: Pick<WorldView, 'width' | 'height'>, sx: number, sy: number): GridPosition | null {
  const x = Math.floor((sx + camera.x) / T);
  const y = Math.floor((sy + camera.y) / T);
  return x >= 0 && y >= 0 && x < view.width && y < view.height ? { x, y } : null;
}

const ALLEGIANCE_COLORS: Record<Allegiance, string> = {
  player: '#3c6fd8',
  enemy: '#b8562e',
  neutral: '#ece6d4',
};

const INK = '#2b2219';

export interface FrameInput {
  readonly view: WorldView;
  readonly T: number;
  readonly camera: Camera;
  readonly terrain: { readonly canvas: HTMLCanvasElement; readonly pixelRatio: number } | null;
  /** Туман війни, уже оновлений для поточного розвіданого. */
  readonly fog: FogPainter | null;
  readonly sprites: SpriteSheet;
  readonly hovered: GridPosition | null;
  /** Вибраний замок (перший клік по ньому). */
  readonly selected: GridPosition | null;
  /** Героя вибрано кліком по ньому: золоте кільце під вершником. */
  readonly heroSelected: boolean;
  readonly reachable: ReadonlyMap<string, number>;
  /** Прокладений маршрут героя (показується, доки герой стоїть). */
  readonly route: RouteDraw | null;
  /** Де малювати героя: клітини з дробом під час руху. */
  readonly hero: HeroDraw | null;
  /** Час кадру (мс) для анімації прапора й кільця. */
  readonly time: number;
  /** prefers-reduced-motion: без погойдування й пульсації. */
  readonly still: boolean;
  readonly pixelRatio: number;
}

export interface RouteDraw {
  /** Старт (клітина героя) і всі кроки. */
  readonly points: readonly GridPosition[];
  /** Хід для кожного кроку (points[i + 1]). */
  readonly turns: readonly number[];
  /** Ціль атаки — червоне кільце. */
  readonly attackTarget: GridPosition | null;
}

export interface HeroDraw {
  readonly armyId: string;
  readonly x: number;
  readonly y: number;
  readonly face: 1 | -1;
  readonly moving: boolean;
}

export function renderFrame(ctx: CanvasRenderingContext2D, input: FrameInput): void {
  const { view, T, camera, terrain, fog, sprites, hovered, selected, heroSelected, reachable, route, hero, time, still, pixelRatio } = input;
  const worldW = view.width * T;
  const worldH = view.height * T;

  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.fillStyle = '#0b0e10';
  ctx.fillRect(0, 0, camera.viewW, camera.viewH);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, -camera.x * pixelRatio, -camera.y * pixelRatio);

  if (!terrain) return;
  const sx = Math.max(0, camera.x);
  const sy = Math.max(0, camera.y);
  const sw = Math.min(worldW - sx, camera.viewW);
  const sh = Math.min(worldH - sy, camera.viewH);
  if (sw > 0 && sh > 0) {
    const r = terrain.pixelRatio;
    ctx.drawImage(terrain.canvas, sx * r, sy * r, sw * r, sh * r, sx, sy, sw, sh);
  }

  const visible = (x: number, y: number, margin = 3) =>
    x * T > camera.x - margin * T && x * T < camera.x + camera.viewW + margin * T && y * T > camera.y - margin * T && y * T < camera.y + camera.viewH + margin * T;

  // Досяжна зона: ледь помітна заливка й золотий контур межі (не сітка квадратів).
  const zone = hero?.moving ? new Map<string, number>() : reachable;
  ctx.fillStyle = 'rgba(255,240,190,.09)';
  ctx.strokeStyle = 'rgba(243,213,140,.7)';
  ctx.lineWidth = 2;
  ctx.setLineDash([T * 0.16, T * 0.1]);
  for (const key of zone.keys()) {
    const [x = 0, y = 0] = key.split(',').map(Number);
    if (!visible(x, y, 1)) continue;
    ctx.fillRect(x * T, y * T, T, T);
    const edge = (dx: number, dy: number) => !zone.has(`${x + dx},${y + dy}`) && !heroAt(view, x + dx, y + dy);
    ctx.beginPath();
    if (edge(0, -1)) {
      ctx.moveTo(x * T, y * T);
      ctx.lineTo(x * T + T, y * T);
    }
    if (edge(0, 1)) {
      ctx.moveTo(x * T, y * T + T);
      ctx.lineTo(x * T + T, y * T + T);
    }
    if (edge(-1, 0)) {
      ctx.moveTo(x * T, y * T);
      ctx.lineTo(x * T, y * T + T);
    }
    if (edge(1, 0)) {
      ctx.moveTo(x * T + T, y * T);
      ctx.lineTo(x * T + T, y * T + T);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  if (route && !hero?.moving) drawRoute(ctx, route, T, time, still);

  // Об'єкти, поселення й армії — знизу вгору, щоб нижчі перекривали вищі.
  const items: { y: number; draw: () => void }[] = [];
  for (const settlement of view.settlements) {
    const { x, y } = settlement.position;
    if (!visible(x, y)) continue;
    items.push({
      y: y + 0.4,
      draw: () => {
        if (selected && selected.x === x && selected.y === y) {
          // Вибраний замок: золота обводка по контуру зображення, що м'яко пульсує.
          const pulse = still ? 1 : 0.8 + 0.2 * Math.sin(time / 260);
          drawSpriteOutline(ctx, sprites, 'settlement_player', x * T + T / 2, y * T + T * 1.02, T * 1.9, Math.max(2, T * 0.05), pulse);
        }
        drawSprite(ctx, sprites, 'settlement_player', x * T + T / 2, y * T + T * 1.02, T * 1.9);
        bigFlag(ctx, x * T + T * 0.92, y * T + T * 0.1, ALLEGIANCE_COLORS[settlement.owner], T, T * 0.7);
      },
    });
  }
  for (const object of view.objects) {
    const { x, y } = object.position;
    if (!visible(x, y)) continue;
    items.push({
      y: y + 0.4,
      draw: () => {
        const width = object.kind === 'banditCamp' ? T * 1.9 : T * 1.55;
        drawSprite(ctx, sprites, object.definitionId as MapSpriteId, x * T + T / 2, y * T + T * 1.02, width);
        bigFlag(ctx, x * T + T * 0.9, y * T + T * 0.12, ALLEGIANCE_COLORS[object.owner], T, T * 0.6);
      },
    });
  }
  for (const army of view.armies) {
    const { x, y } = army.position;
    if (hero && army.id === hero.armyId) continue;
    if (!visible(x, y)) continue;
    const sharesCell =
      view.objects.some((o) => o.position.x === x && o.position.y === y) ||
      view.settlements.some((s) => s.position.x === x && s.position.y === y);
    items.push({
      y: y + 0.5,
      draw: () => drawArmy(ctx, x * T + T / 2 + (sharesCell ? T * 0.3 : 0), y * T + T * (sharesCell ? 0.86 : 0.62), T, army.owner, army.heroName, army.sizeEstimate),
    });
  }
  if (hero) {
    // Вершник стоїть перед фортецею, якщо герой у поселенні, інакше — посеред клітини.
    const inTown = !hero.moving && view.settlements.some((st) => st.position.x === hero.x && st.position.y === hero.y);
    items.push({
      y: hero.y + 0.5,
      draw: () => {
        const fx = hero.x * T + T / 2 + (inTown ? T * 0.66 : 0);
        const fy = hero.y * T + T * (inTown ? 1.22 : 0.86);
        if (heroSelected && !hero.moving) drawSelectionRing(ctx, fx, fy, T, still ? 1 : 0.8 + 0.2 * Math.sin(time / 260));
        drawHeroFigure(ctx, { x: fx, y: fy, T, face: hero.face, moving: hero.moving, time, side: 'player', still });
      },
    });
  }
  items.sort((a, b) => a.y - b.y).forEach((item) => item.draw());

  if (fog && sw > 0 && sh > 0) {
    const k = fog.scale;
    ctx.drawImage(fog.layer, sx * k, sy * k, sw * k, sh * k, sx, sy, sw, sh);
  }

  if (hovered) {
    ctx.strokeStyle = reachable.has(`${hovered.x},${hovered.y}`) ? '#f3d58c' : 'rgba(255,248,220,.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(hovered.x * T + 2, hovered.y * T + 2, T - 4, T - 4);
  }
}

const ROUTE_TODAY = '#8fe05a';
const ORIGIN = [0, 0] as const;
const ROUTE_LATER = '#f0805c';
const ROUTE_ATTACK = '#d9472b';

/** Маршрут героя (як у «Богатирях»): зелене — цей хід, червоне — далі, стрілки, номери ходів, ціль. */
function drawRoute(ctx: CanvasRenderingContext2D, route: RouteDraw, T: number, time: number, still: boolean): void {
  const { points, turns } = route;
  const colorOf = (turn: number) => (turn === 1 ? ROUTE_TODAY : ROUTE_LATER);
  const px = points.map((p) => [p.x * T + T / 2, p.y * T + T / 2] as const);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (px.length > 1) {
    ctx.beginPath();
    px.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = 'rgba(25,18,8,.6)';
    ctx.lineWidth = T * 0.22;
    ctx.stroke();
    for (let i = 1; i < px.length; i++) {
      const [x0, y0] = px[i - 1] ?? ORIGIN;
      const [x1, y1] = px[i] ?? ORIGIN;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.strokeStyle = colorOf(turns[i - 1] ?? 1);
      ctx.lineWidth = T * 0.11;
      ctx.stroke();
    }
    // Стрілки напрямку на проміжних клітинах.
    for (let i = 1; i < px.length - 1; i++) {
      const [x0, y0] = px[i - 1] ?? ORIGIN;
      const [x1, y1] = px[i + 1] ?? ORIGIN;
      const [x, y] = px[i] ?? ORIGIN;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
      ctx.beginPath();
      ctx.moveTo(T * 0.16, 0);
      ctx.lineTo(-T * 0.1, -T * 0.14);
      ctx.lineTo(-T * 0.03, 0);
      ctx.lineTo(-T * 0.1, T * 0.14);
      ctx.closePath();
      ctx.fillStyle = colorOf(turns[i - 1] ?? 1);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }
    // Номер ходу там, де починається новий хід.
    for (let i = 1; i < turns.length; i++) {
      if (turns[i] === turns[i - 1]) continue;
      const [x, y] = px[i] ?? ORIGIN;
      ctx.fillStyle = '#fff4d6';
      ctx.beginPath();
      ctx.arc(x, y - T * 0.32, T * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `700 ${Math.round(T * 0.22)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(turns[i]), x, y - T * 0.31);
    }
    // Кінець маршруту: пульсуюче кільце з хрестиком.
    const [ex, ey] = px[px.length - 1] ?? ORIGIN;
    const pulse = still ? 0 : Math.sin(time / 250) * T * 0.03;
    const endColor = colorOf(turns[turns.length - 1] ?? 1);
    ctx.beginPath();
    ctx.arc(ex, ey, T * 0.26 + pulse, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(25,18,8,.6)';
    ctx.lineWidth = T * 0.14;
    ctx.stroke();
    ctx.strokeStyle = endColor;
    ctx.lineWidth = T * 0.07;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex - T * 0.1, ey - T * 0.1);
    ctx.lineTo(ex + T * 0.1, ey + T * 0.1);
    ctx.moveTo(ex + T * 0.1, ey - T * 0.1);
    ctx.lineTo(ex - T * 0.1, ey + T * 0.1);
    ctx.strokeStyle = INK;
    ctx.lineWidth = T * 0.09;
    ctx.stroke();
    ctx.strokeStyle = endColor;
    ctx.lineWidth = T * 0.05;
    ctx.stroke();
  }

  if (route.attackTarget) {
    const { x, y } = route.attackTarget;
    ctx.beginPath();
    ctx.arc(x * T + T / 2, y * T + T / 2, T * 0.56, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(25,18,8,.6)';
    ctx.lineWidth = T * 0.13;
    ctx.stroke();
    ctx.strokeStyle = ROUTE_ATTACK;
    ctx.lineWidth = T * 0.06;
    ctx.stroke();
  }
}

/** Золоте кільце під ногами вибраного героя; pulse (0…1) — яскравість. */
function drawSelectionRing(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, pulse: number): void {
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.beginPath();
  ctx.ellipse(x, y, T * 0.42, T * 0.16, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(243, 213, 140, 0.25)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, T * 0.05);
  ctx.strokeStyle = '#f3d58c';
  ctx.shadowColor = 'rgba(243, 213, 140, 0.8)';
  ctx.shadowBlur = T * 0.15;
  ctx.stroke();
  ctx.restore();
}

function heroAt(view: WorldView, x: number, y: number): boolean {
  return view.hero?.position.x === x && view.hero.position.y === y;
}

/** Золоті силуети спрайтів для обводки, по одному на зображення. */
const silhouettes = new WeakMap<DrawableImage, HTMLCanvasElement>();
const OUTLINE_GOLD = '#f3d58c';

function goldSilhouette(image: DrawableImage): HTMLCanvasElement {
  const cached = silhouettes.get(image);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const c = canvas.getContext('2d');
  if (c) {
    c.drawImage(image, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = OUTLINE_GOLD;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  silhouettes.set(image, canvas);
  return canvas;
}

/**
 * Обводка спрайта по його контуру: золотий силует, зсунутий на `thickness` у 8 напрямках,
 * з м'яким сяйвом. Малюється перед самим спрайтом, тож видно лише край.
 */
function drawSpriteOutline(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteSheet,
  id: MapSpriteId,
  cx: number,
  bottom: number,
  width: number,
  thickness: number,
  alpha: number,
): void {
  const image = sprites.get(id)?.[0];
  if (!image) return;
  const height = (image.height / image.width) * width;
  const silhouette = goldSilhouette(image);
  const left = cx - width / 2;
  const top = bottom - height;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(243,213,140,.9)';
  ctx.shadowBlur = thickness * 4;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    ctx.drawImage(silhouette, left + Math.cos(angle) * thickness, top + Math.sin(angle) * thickness, width, height);
  }
  ctx.restore();
}

function drawSprite(ctx: CanvasRenderingContext2D, sprites: SpriteSheet, id: MapSpriteId, cx: number, bottom: number, width: number): void {
  const image = sprites.get(id)?.[0];
  if (!image) {
    ctx.fillStyle = '#7d6b55';
    ctx.fillRect(cx - width * 0.25, bottom - width * 0.45, width * 0.5, width * 0.45);
    ctx.strokeStyle = INK;
    ctx.strokeRect(cx - width * 0.25, bottom - width * 0.45, width * 0.5, width * 0.45);
    return;
  }
  const height = (image.height / image.width) * width;
  ctx.fillStyle = 'rgba(25,30,15,.3)';
  ctx.beginPath();
  ctx.ellipse(cx + width * 0.06, bottom - width * 0.02, width * 0.42, width * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(image, cx - width / 2, bottom - height, width, height);
}

function bigFlag(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, T: number, h: number): void {
  ctx.strokeStyle = '#4a3420';
  ctx.lineWidth = Math.max(1.5, T * 0.045);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y);
  ctx.stroke();
  const fw = h * 0.6;
  const fh = h * 0.36;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + fw * 0.5, y - fh * 0.15, x + fw, y + fh * 0.1);
  ctx.lineTo(x + fw * 0.8, y + fh * 0.5);
  ctx.lineTo(x + fw, y + fh * 0.9);
  ctx.quadraticCurveTo(x + fw * 0.5, y + fh * 0.75, x, y + fh);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#e0ad4f';
  ctx.beginPath();
  ctx.arc(x, y, T * 0.035, 0, Math.PI * 2);
  ctx.fill();
}

const SIZE_PIPS: Record<string, number> = { small: 1, medium: 2, large: 3 };

function drawArmy(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  T: number,
  owner: Allegiance,
  heroName: string | null,
  sizeEstimate: string | null,
): void {
  const radius = T * (heroName ? 0.3 : 0.26);
  ctx.fillStyle = 'rgba(20,15,8,.45)';
  ctx.beginPath();
  ctx.ellipse(cx + radius * 0.15, cy + radius * 0.95, radius * 0.95, radius * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  if (heroName) {
    // Прапор героя над медальйоном.
    ctx.strokeStyle = '#4a3420';
    ctx.lineWidth = Math.max(1.5, T * 0.04);
    ctx.beginPath();
    ctx.moveTo(cx + radius * 0.75, cy - radius * 0.2);
    ctx.lineTo(cx + radius * 0.75, cy - radius * 2.1);
    ctx.stroke();
    ctx.fillStyle = ALLEGIANCE_COLORS[owner];
    ctx.beginPath();
    ctx.moveTo(cx + radius * 0.75, cy - radius * 2.1);
    ctx.lineTo(cx + radius * 1.75, cy - radius * 1.8);
    ctx.lineTo(cx + radius * 0.75, cy - radius * 1.45);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const gradient = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.35, radius * 0.1, cx, cy, radius);
  gradient.addColorStop(0, owner === 'player' ? '#7aa0f0' : '#e08a5c');
  gradient.addColorStop(1, ALLEGIANCE_COLORS[owner]);
  ctx.fillStyle = gradient;
  ctx.strokeStyle = owner === 'player' ? '#f3d58c' : INK;
  ctx.lineWidth = Math.max(2, T * 0.06);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fff6df';
  ctx.font = `bold ${Math.round(radius * 1.05)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(heroName ? (heroName[0] ?? '★').toUpperCase() : '?', cx, cy + 1);

  // Приблизний розмір чужої армії — крапки під медальйоном (I-23).
  const pips = sizeEstimate ? (SIZE_PIPS[sizeEstimate] ?? 0) : 0;
  for (let i = 0; i < pips; i++) {
    const px = cx + (i - (pips - 1) / 2) * radius * 0.55;
    ctx.fillStyle = '#f3d58c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px, cy + radius * 1.2, radius * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
