// Генератор карти місії «Вигнанець» 48 × 36 (SCENARIO_01.md §3).
// Запуск: node tools/generate-scenario01-map.mjs
// Друкує рядки місцевості й доріг для src/config/content/scenario01.ts.
// Детермінований: однаковий результат при кожному запуску.

const W = 48;
const H = 36;

// Ключові точки (усі на прохідних клітинах).
const FORT = [6, 18];
const STONE = [10, 28];
const LUMBER = [22, 6];
const MINE = [28, 12];
const LAIR = [40, 24];
const BRIDGE_Y = 18;
const FORD_Y = 6;

function hash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function vnoise(x, y, salt) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const a = hash(xi, yi, salt);
  const b = hash(xi + 1, yi, salt);
  const c = hash(xi, yi + 1, salt);
  const d = hash(xi + 1, yi + 1, salt);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(x, y, salt) {
  return vnoise(x, y, salt) * 0.6 + vnoise(x * 2.1, y * 2.1, salt + 1) * 0.3 + vnoise(x * 4.3, y * 4.3, salt + 2) * 0.1;
}

const grid = Array.from({ length: H }, () => Array(W).fill('.'));
const roads = Array.from({ length: H }, () => Array(W).fill('.'));
const set = (x, y, c) => {
  if (x >= 0 && y >= 0 && x < W && y < H) grid[y][x] = c;
};

/** Зона з нерівним краєм: rect + шум по відстані до краю. */
function zone(x0, x1, y0, y1, c, salt, roughness = 2.2) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = Math.max(x0 - x, 0, x - x1);
      const dy = Math.max(y0 - y, 0, y - y1);
      const outside = Math.hypot(dx, dy);
      const edge = (fbm(x * 0.35, y * 0.35, salt) - 0.5) * roughness * 2;
      if (outside + edge < 0.5) grid[y][x] = c;
    }
  }
}

function blob(cx, cy, r, c, salt) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.15);
      if (d + (fbm(x * 0.6, y * 0.6, salt) - 0.5) * 1.6 < r) grid[y][x] = c;
    }
  }
}

// 1. Великі зони (масштаб зон 24 × 18 × 2).
zone(0, 27, 0, 10, 'f', 11, 2.6); // північний ліс
zone(36, 47, 0, 12, 'm', 21, 2.0); // гірський хребет на північному сході
zone(24, 35, 7, 14, 'h', 31, 1.8); // пагорби навколо шахти
zone(35, 47, 21, 31, 'h', 41, 2.0); // пагорби лігва
zone(26, 34, 27, 35, 's', 51, 2.0); // болото
zone(19, 23, 28, 33, 'f', 61, 1.4); // гай на півдні
zone(1, 4, 6, 9, 'f', 71, 1.2); // гай на заході
zone(42, 47, 32, 35, 'f', 81, 1.0); // ліс на південному сході

// Галявини в північному лісі.
blob(9, 4, 2.2, '.', 91);
blob(20, 9, 1.8, '.', 92);

// Озера.
blob(5, 31, 2.6, 'w', 101);
blob(24, 23, 1.9, 'w', 102);

// 2. Річка: звивиста, 4-зв'язна (щоб не перетнути діагоналлю).
const riverPoints = [[17, 0], [16, 6], [17, 12], [16, 18], [17, 24], [15, 30], [16, 35]];
function riverX(y) {
  for (let i = 1; i < riverPoints.length; i++) {
    const [x0, y0] = riverPoints[i - 1];
    const [x1, y1] = riverPoints[i];
    if (y <= y1) {
      const t = (y - y0) / (y1 - y0);
      return Math.round(x0 + (x1 - x0) * smooth(t) + Math.sin(y * 0.9) * 0.6);
    }
  }
  return riverPoints.at(-1)[0];
}
let previous = null;
for (let y = 0; y < H; y++) {
  const x = riverX(y);
  set(x, y, 'w');
  if (previous !== null && previous !== x) {
    // Поворот: заповнюємо проміжні клітини в цьому ряду.
    for (let k = Math.min(previous, x); k <= Math.max(previous, x); k++) set(k, y, 'w');
  }
  previous = x;
}
// Міст на головній дорозі й брід на півночі: увесь перетин річки в цьому ряду.
for (let x = 0; x < W; x++) {
  if (grid[BRIDGE_Y][x] === 'w' && Math.abs(x - 16) <= 2) grid[BRIDGE_Y][x] = 'b';
  if (grid[FORD_Y][x] === 'w' && Math.abs(x - 16) <= 2) grid[FORD_Y][x] = 'd';
}

// 3. Дороги: головна на схід через міст, відгалуження до шахти й лігва.
const road = (x, y) => {
  roads[y][x] = '=';
  if (grid[y][x] === 'w') grid[y][x] = 'b';
  if (grid[y][x] === 'm' || grid[y][x] === 's') grid[y][x] = 'h';
};
for (let x = FORT[0]; x <= 45; x++) road(x, BRIDGE_Y);
for (let y = MINE[1]; y < BRIDGE_Y; y++) road(MINE[0], y);
for (let y = BRIDGE_Y + 1; y <= LAIR[1]; y++) road(LAIR[0], y);

// 4. Ключові клітини — прохідні.
const ensure = ([x, y], c) => set(x, y, c);
ensure(FORT, '.');
ensure(STONE, '.');
ensure(LUMBER, 'f');
ensure(MINE, 'h');
ensure(LAIR, 'h');
// Підхід до лісового табору з броду.
for (let x = 17; x <= LUMBER[0]; x++) if (grid[FORD_Y][x] === 'm') grid[FORD_Y][x] = 'f';

const rows = grid.map((r) => r.join(''));
const roadRows = roads.map((r) => r.join(''));
console.log(JSON.stringify(rows, null, 2));
console.log(JSON.stringify(roadRows, null, 2));
const at = ([x, y]) => grid[y][x];
console.error('fort', at(FORT), 'stone', at(STONE), 'lumber', at(LUMBER), 'mine', at(MINE), 'lair', at(LAIR));
