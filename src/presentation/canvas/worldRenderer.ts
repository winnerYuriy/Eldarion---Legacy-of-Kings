import type { Allegiance, WorldView } from '../../application/queries/worldView';
import type { GridPosition } from '../../domain/shared/schema';
import type { TerrainType } from '../../domain/world/world';
import type { MapSpriteId } from '../assets';
import type { SpriteSheet } from './sprites';

/*
 * Canvas-рендерер глобальної карти (TECHNICAL_DESIGN.md §11): отримує read-only
 * модель і малює її. Нічого не змінює в домені; ввід обробляє MapPanel.
 */

export interface MapLayout {
  readonly cell: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly height: number;
}

/** Найбільша клітина, що вміщує всю карту в полотно, з центруванням. */
export function computeLayout(view: Pick<WorldView, 'width' | 'height'>, canvasWidth: number, canvasHeight: number): MapLayout {
  const cell = Math.max(8, Math.floor(Math.min(canvasWidth / view.width, canvasHeight / view.height)));
  return {
    cell,
    offsetX: Math.floor((canvasWidth - cell * view.width) / 2),
    offsetY: Math.floor((canvasHeight - cell * view.height) / 2),
    width: canvasWidth,
    height: canvasHeight,
  };
}

/** Клітина під точкою полотна (у CSS-пікселях); null — поза картою. */
export function cellAt(layout: MapLayout, view: Pick<WorldView, 'width' | 'height'>, x: number, y: number): GridPosition | null {
  const cx = Math.floor((x - layout.offsetX) / layout.cell);
  const cy = Math.floor((y - layout.offsetY) / layout.cell);
  return cx >= 0 && cy >= 0 && cx < view.width && cy < view.height ? { x: cx, y: cy } : null;
}

const TERRAIN_COLORS: Record<TerrainType, string> = {
  plain: '#71883f',
  forest: '#4a6a2f',
  hill: '#8a8550',
  swamp: '#4d5a3c',
  mountain: '#6d6a62',
  water: '#2e5d86',
  ford: '#4f7a8a',
  bridge: '#2e5d86',
};

const ALLEGIANCE_COLORS: Record<Allegiance, string> = {
  player: '#3c6fd8',
  enemy: '#b3392c',
  neutral: '#8c8577',
};

/** Детермінований «шум» клітини: однаковий вигляд карти між кадрами й сесіями. */
function hash(x: number, y: number, salt = 0): number {
  let h = (x * 374761393 + y * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function shade(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) * (1 + amount));
  const g = clamp(((n >> 8) & 255) * (1 + amount));
  const b = clamp((n & 255) * (1 + amount));
  return `rgb(${r} ${g} ${b})`;
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteSheet,
  id: MapSpriteId,
  centerX: number,
  bottomY: number,
  width: number,
  fallback: () => void,
): void {
  const image = sprites.get(id);
  if (!image) {
    fallback();
    return;
  }
  const height = (image.naturalHeight / image.naturalWidth) * width;
  ctx.drawImage(image, centerX - width / 2, bottomY - height, width, height);
}

export interface RenderState {
  readonly hovered: GridPosition | null;
  readonly reachableKeys: ReadonlySet<string>;
}

export function renderWorld(
  ctx: CanvasRenderingContext2D,
  view: WorldView,
  layout: MapLayout,
  sprites: SpriteSheet,
  ui: RenderState,
): void {
  const { cell, offsetX, offsetY } = layout;
  const px = (x: number) => offsetX + x * cell;
  const py = (y: number) => offsetY + y * cell;
  const tile = (x: number, y: number) => view.tiles[y * view.width + x];

  ctx.clearRect(0, 0, layout.width, layout.height);
  ctx.fillStyle = '#0f0c09';
  ctx.fillRect(0, 0, layout.width, layout.height);

  // 1. Місцевість.
  for (let y = 0; y < view.height; y++) {
    for (let x = 0; x < view.width; x++) {
      const t = tile(x, y);
      if (!t) continue;
      ctx.fillStyle = shade(TERRAIN_COLORS[t.terrain], (hash(x, y) - 0.5) * 0.12);
      ctx.fillRect(px(x), py(y), cell + 1, cell + 1);
      if (t.terrain === 'water' || t.terrain === 'bridge' || t.terrain === 'ford') {
        ctx.strokeStyle = 'rgb(255 255 255 / 0.12)';
        ctx.lineWidth = Math.max(1, cell * 0.04);
        for (let i = 0; i < 2; i++) {
          const wy = py(y) + cell * (0.3 + i * 0.4);
          ctx.beginPath();
          ctx.moveTo(px(x) + cell * 0.15, wy);
          ctx.quadraticCurveTo(px(x) + cell * 0.5, wy - cell * 0.08, px(x) + cell * 0.85, wy);
          ctx.stroke();
        }
      }
      if (t.terrain === 'ford') {
        ctx.fillStyle = 'rgb(190 170 120 / 0.55)';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(px(x) + cell * (0.2 + i * 0.2), py(y) + cell * (0.5 + (i % 2) * 0.1), cell * 0.07, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // 2. Дороги й міст.
  ctx.lineCap = 'round';
  for (let y = 0; y < view.height; y++) {
    for (let x = 0; x < view.width; x++) {
      const t = tile(x, y);
      if (!t?.road) continue;
      const cx = px(x) + cell / 2;
      const cy = py(y) + cell / 2;
      ctx.strokeStyle = t.terrain === 'bridge' ? '#8a6a3f' : '#a88d5c';
      ctx.lineWidth = t.terrain === 'bridge' ? cell * 0.42 : cell * 0.16;
      let linked = false;
      const isRoad = (cx2: number, cy2: number) =>
        cx2 >= 0 && cy2 >= 0 && cx2 < view.width && cy2 < view.height && (tile(cx2, cy2)?.road ?? false);
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]] as const) {
        // Діагональ лише для доріг, що справді йдуть навскіс: якщо клітини вже
        // з'єднані через сусіда по прямій, діагональ дала б зайвий трикутник на розвилці.
        const diagonal = dx !== 0 && dy !== 0;
        if (diagonal && (isRoad(x + dx, y) || isRoad(x, y + dy))) continue;
        if (isRoad(x + dx, y + dy)) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + dx * cell, cy + dy * cell);
          ctx.stroke();
          linked = true;
        }
      }
      if (!linked) {
        ctx.beginPath();
        ctx.arc(cx, cy, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3. Досяжні клітини й наведення.
  for (const key of ui.reachableKeys) {
    const [x = 0, y = 0] = key.split(',').map(Number);
    ctx.fillStyle = 'rgb(243 213 140 / 0.16)';
    ctx.fillRect(px(x) + 1, py(y) + 1, cell - 2, cell - 2);
  }
  ctx.strokeStyle = 'rgb(0 0 0 / 0.12)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= view.width; x++) {
    ctx.beginPath();
    ctx.moveTo(px(x) + 0.5, py(0));
    ctx.lineTo(px(x) + 0.5, py(view.height));
    ctx.stroke();
  }
  for (let y = 0; y <= view.height; y++) {
    ctx.beginPath();
    ctx.moveTo(px(0), py(y) + 0.5);
    ctx.lineTo(px(view.width), py(y) + 0.5);
    ctx.stroke();
  }

  // 4. Декор, об'єкти й армії — рядок за рядком, щоб нижні перекривали верхні.
  const objectsByCell = new Map(view.objects.map((o) => [`${o.position.x},${o.position.y}`, o]));
  const settlementsByCell = new Map(view.settlements.map((s) => [`${s.position.x},${s.position.y}`, s]));
  const armiesByCell = new Map<string, WorldView['armies'][number][]>();
  for (const army of view.armies) {
    const key = `${army.position.x},${army.position.y}`;
    armiesByCell.set(key, [...(armiesByCell.get(key) ?? []), army]);
  }

  for (let y = 0; y < view.height; y++) {
    for (let x = 0; x < view.width; x++) {
      const t = tile(x, y);
      if (!t) continue;
      const key = `${x},${y}`;
      const cx = px(x) + cell / 2;
      const bottom = py(y) + cell * 0.95;
      const occupied = objectsByCell.has(key) || settlementsByCell.has(key) || t.road;

      if (!occupied) drawDecoration(ctx, sprites, t.terrain, x, y, cx, bottom, cell);

      const settlement = settlementsByCell.get(key);
      if (settlement) {
        drawSprite(ctx, sprites, 'settlement_player', cx, bottom + cell * 0.05, cell * 1.55, () =>
          fallbackBlock(ctx, cx, bottom, cell, '#d9cfb8'),
        );
        drawBanner(ctx, px(x) + cell * 0.88, py(y) + cell * 0.08, cell, ALLEGIANCE_COLORS[settlement.owner]);
      }
      const object = objectsByCell.get(key);
      if (object) {
        const width = object.kind === 'banditCamp' ? cell * 1.5 : cell * 1.25;
        drawSprite(ctx, sprites, object.definitionId as MapSpriteId, cx, bottom + cell * 0.05, width, () =>
          fallbackBlock(ctx, cx, bottom, cell, '#7d6b55'),
        );
        drawBanner(ctx, px(x) + cell * 0.88, py(y) + cell * 0.08, cell, ALLEGIANCE_COLORS[object.owner]);
      }
      for (const army of armiesByCell.get(key) ?? []) {
        const offset = object || settlement ? cell * 0.28 : 0;
        drawArmyToken(ctx, cx + offset, py(y) + cell * 0.62 + offset * 0.4, cell, army.owner, army.heroName);
      }
    }
  }

  // 5. Рамка клітини під курсором.
  if (ui.hovered) {
    ctx.strokeStyle = ui.reachableKeys.has(`${ui.hovered.x},${ui.hovered.y}`) ? '#f3d58c' : 'rgb(255 255 255 / 0.5)';
    ctx.lineWidth = Math.max(2, cell * 0.06);
    ctx.strokeRect(px(ui.hovered.x) + 1.5, py(ui.hovered.y) + 1.5, cell - 3, cell - 3);
  }
}

function drawDecoration(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteSheet,
  terrain: TerrainType,
  x: number,
  y: number,
  cx: number,
  bottom: number,
  cell: number,
): void {
  const r = hash(x, y, 7);
  switch (terrain) {
    case 'forest': {
      const trees: MapSpriteId[] = ['pine_1', 'pine_2', 'oak_1', 'oak_2'];
      const first = trees[Math.floor(r * trees.length)] ?? 'pine_1';
      const second = trees[Math.floor(hash(x, y, 3) * trees.length)] ?? 'oak_1';
      drawSprite(ctx, sprites, first, cx - cell * 0.2, bottom - cell * 0.18, cell * 0.55, () => fallbackTree(ctx, cx - cell * 0.2, bottom - cell * 0.18, cell));
      drawSprite(ctx, sprites, second, cx + cell * 0.2, bottom, cell * 0.6, () => fallbackTree(ctx, cx + cell * 0.2, bottom, cell));
      break;
    }
    case 'hill':
      drawSprite(ctx, sprites, 'hill', cx, bottom, cell * 0.95, () => fallbackBlock(ctx, cx, bottom, cell, '#9d9660'));
      break;
    case 'mountain': {
      const peaks: MapSpriteId[] = ['mountain_big', 'mountain_small', 'mountain_twin'];
      const id = peaks[Math.floor(r * peaks.length)] ?? 'mountain_big';
      drawSprite(ctx, sprites, id, cx, bottom + cell * 0.05, cell * 1.15, () => fallbackBlock(ctx, cx, bottom, cell, '#8a8680'));
      break;
    }
    case 'swamp':
      drawSprite(ctx, sprites, 'reeds', cx + (r - 0.5) * cell * 0.4, bottom, cell * 0.45, () => undefined);
      break;
    case 'plain':
      if (r > 0.82) drawSprite(ctx, sprites, 'bush', cx + (hash(x, y, 9) - 0.5) * cell * 0.5, bottom - cell * 0.1, cell * 0.35, () => undefined);
      break;
    default:
      break;
  }
}

function fallbackTree(ctx: CanvasRenderingContext2D, cx: number, bottom: number, cell: number): void {
  ctx.fillStyle = '#2f4a22';
  ctx.beginPath();
  ctx.moveTo(cx, bottom - cell * 0.55);
  ctx.lineTo(cx - cell * 0.18, bottom);
  ctx.lineTo(cx + cell * 0.18, bottom);
  ctx.fill();
}

function fallbackBlock(ctx: CanvasRenderingContext2D, cx: number, bottom: number, cell: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(cx - cell * 0.3, bottom - cell * 0.5, cell * 0.6, cell * 0.5);
}

function drawBanner(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, color: string): void {
  const size = Math.max(5, cell * 0.16);
  ctx.fillStyle = '#2a1f14';
  ctx.fillRect(x - 1, y, 2, size * 2);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * 1.4, y + size * 0.5);
  ctx.lineTo(x, y + size);
  ctx.fill();
}

function drawArmyToken(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cell: number,
  owner: Allegiance,
  heroName: string | null,
): void {
  const radius = cell * 0.26;
  ctx.fillStyle = 'rgb(0 0 0 / 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + radius * 0.9, radius * 0.9, radius * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ALLEGIANCE_COLORS[owner];
  ctx.strokeStyle = owner === 'player' ? '#f3d58c' : '#2a1f14';
  ctx.lineWidth = Math.max(1.5, cell * 0.05);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff6df';
  ctx.font = `bold ${Math.round(radius * 1.1)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(heroName ? (heroName[0] ?? '★').toUpperCase() : owner === 'enemy' ? '?' : '⚑', cx, cy + 1);
}
