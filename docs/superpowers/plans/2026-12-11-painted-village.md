# Мальоване село — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** сітку карток ділянок на вкладці «Поселення» замінює мальоване село: картина-тло 16:9, на ній 16 ділянок; клік на ділянку відкриває вікно (розчистка, будівництво або вікно будівлі); поки картинок немає — заглушки; промпти для тла й будівель за рівнями — у `ART_PROMPTS.md`.

**Architecture:** координати ділянок — у контенті (`src/config/content/villageLayout.ts`), наявні картинки — у наборі `SETTLEMENT_ART` (`src/presentation/assets.ts`), як `UNIT_ART` для воїнів: ключ, якого немає в наборі, дає заглушку й жодного запиту до сервера. Компонент `VillageView` малює тло й ділянки-кнопки; `SettlementPanel` тримає `openSlotId` і показує одне вікно: `UnlockWindow` (закрита ділянка), наявне `BuildWindow` (порожня), нове `BuildingWindow` (будівля: працівники, покращення, майстерня, знесення). Вікна читають ділянку з поточного `view` за id, тож після дії показують свіжі дані. Домен і запити не змінюються.

**Tech Stack:** React 19, TypeScript strict, CSS, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-settlement-growth-design.md` §8, §9 (ця частина). §7.1–§7.3 уже зроблено.

**Style reference (від власника, 2026-12-11):** `incoming-art/reference/cozy_village_style.webp` — розбудоване село в стилі §6 `ART_PROMPTS.md`. Власник вирішив брати його лише за зразок стилю: тло малюється без будівель.

## Global Constraints

- Тло: `public/assets/images/settlement/village_bg.webp`, 16:9. Будівлі: `public/assets/images/settlement/<buildingId>_<level>.webp`; ратуша — `town_hall_<рівень фортеці>.webp` (запит уже дає ратуші `level` = рівень фортеці); `plot_empty.webp`, `plot_locked.webp`. Разом 8 × 3 + 3 + 2 = 29 зображень і тло.
- Заглушки: без тла — однотонна зелена галявина (градієнт); без картинки будівлі — кругла «табличка» з емодзі (`buildingIcon`) і римським рівнем; закрита ділянка — 🌿, порожня — 🌱.
- Ділянка — `<button>` з `aria-label`: `Ділянка 6: Заблокована ділянка`, `Ділянка 5: Вільна ділянка`, `Ділянка 2: Ферма, рівень I, працівники 10/10` (без частини про працівників, якщо `maxWorkers = 0`). Атрибути `data-slot`, `data-level` (лише з будівлею). Tab і Enter працюють, бо це кнопки.
- Підпис під ділянкою (видно завжди): назва й рівень; для будівель із працівниками — `👷 n/max`. Наведення й фокус підсвічують ділянку.
- Картина вписується в панель зі збереженням пропорцій (`aspect-ratio: 16 / 9`, ширина 100%); ділянки позиціоновані у відсотках; бічні панелі лишаються.
- Назви кнопок у вікнах лишаються ті самі, що були на картках: `Будувати`, `Розчистити · <ціна>`, `Додати працівника: <назва>`, `Зняти працівника: <назва>`, `Покращити: <назва>`, `Відкрити: <назва>`, `Знести: <назва>`.
- Тексти — у `strings.uk.ts`; коміти з рядком `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; у кінці `npm run check` і `npx playwright test` — зелені.

## Review Focus

1. **Ділянки 9–16 з'являються лише після підвищення фортеці:** розмітка має всі 16 позицій, і вони не накладаються. Тест — Task 1, `villageLayout.test.ts`.
2. **Малий екран (власник грає на малих екранах):** на 390 × 844 ділянки видно, клік відкриває вікно, вікно прокручується. Тест — Task 1, e2e.
3. **Клавіатура:** Tab до ділянки, Enter відкриває вікно, Esc закриває й повертає фокус. Тест — Task 1, e2e.
4. **Без картинок немає запитів 404:** поки ключа немає в `SETTLEMENT_ART`, `<img>` не рендериться. Тест — Task 1, unit (`settlementArtUrl` → `null`) і e2e (`trackErrors` без помилок).
5. **Вікно будівлі показує свіжі дані після дії:** «Додати працівника» у вікні одразу змінює `n/max` і у вікні, і в підписі ділянки. Тест — Task 1, e2e.

---

### Task 1: Мальоване село із заглушками

**Files:**
- Create: `src/config/content/villageLayout.ts`, `src/config/content/villageLayout.test.ts`
- Modify: `src/presentation/assets.ts` (набір `SETTLEMENT_ART`, `settlementArtUrl`); Create: `src/presentation/assets.test.ts`
- Create: `src/presentation/settlement/VillageView.tsx`, `src/presentation/settlement/BuildingWindow.tsx`, `src/presentation/settlement/UnlockWindow.tsx`
- Modify: `src/presentation/settlement/SettlementPanel.tsx`
- Delete: `src/presentation/settlement/SlotCard.tsx`; стилі `.slot*`, `.slots` у `src/app/styles.css` (зокрема невживані `.slot__status`, `.slot--constructing`); `turnsLeftText` у `format.ts` і його тест, якщо більше ніде не вживається
- Modify: `src/config/content/strings.uk.ts`, `src/app/styles.css`
- Modify: `tests/e2e/settlement.spec.ts`, `tests/e2e/army.spec.ts`, `tests/e2e/map.spec.ts` (новий шлях: клік на ділянку → вікно → кнопка); за потреби помічник `openPlot(page, slotId)` у `tests/e2e/helpers.ts`

**Interfaces:**
- Produces (`villageLayout.ts`): `export interface PlotPosition { readonly slotIndex: number; readonly x: number; readonly y: number }` (частки ширини й висоти тла, центр ділянки); `export const VILLAGE_PLOTS: readonly PlotPosition[]`; `export function plotPosition(slotIndex: number): PlotPosition | undefined`.
  Початкові координати (під композицію тла з Task 2: ратуша в центрі, частокіл по колу, ворота знизу посередині, річка в правому нижньому куті):

  | Ділянка | x | y | | Ділянка | x | y |
  |---:|---:|---:|---|---:|---:|---:|
  | 1 | 0.50 | 0.42 | | 9 | 0.14 | 0.58 |
  | 2 | 0.30 | 0.62 | | 10 | 0.84 | 0.30 |
  | 3 | 0.22 | 0.40 | | 11 | 0.20 | 0.20 |
  | 4 | 0.33 | 0.22 | | 12 | 0.86 | 0.56 |
  | 5 | 0.67 | 0.24 | | 13 | 0.50 | 0.14 |
  | 6 | 0.74 | 0.44 | | 14 | 0.24 | 0.80 |
  | 7 | 0.66 | 0.64 | | 15 | 0.62 | 0.82 |
  | 8 | 0.40 | 0.68 | | 16 | 0.80 | 0.76 |

  Коли з'явиться справжнє тло, ці числа підганяються під нього — це єдине місце.
- Produces (`assets.ts`): `export const SETTLEMENT_ART: ReadonlySet<string>` (зараз порожній); `export function settlementArtUrl(key: string, available: ReadonlySet<string> = SETTLEMENT_ART): string | null` → `${base}assets/images/settlement/${key}.webp` або `null`. Ключі: `village_bg`, `plot_empty`, `plot_locked`, `<definitionId>_<level>`.
- Produces (компоненти):
  - `VillageView({ view: SettlementView; onOpen: (slotId: Id) => void })`;
  - `BuildingWindow({ slot: SlotView; workshop: boolean; onAssign; onUnassign; onUpgrade; onOpenWorkshop; onDemolish; onClose })` — розділи: рівень; працівники (`Stepper`-подібні −/+ з `aria-label` як вище, `👷 n/max`); покращення (ціна з `missing`, ефекти «Робочих місць: 10 → 15» або причина блокування — усі причини з `blockedBy`, постійні (`TIER_TOO_LOW`, `MAX_LEVEL_REACHED`) першими; без `upgrade` — нічого); кнопка `Відкрити: <назва>` для майстерень; кнопка `Знести: <назва>` з поверненням, якщо `demolishable`. `Window name="building"`, заголовок — назва й рівень.
  - `UnlockWindow({ slot; cost: ResourceBundle; affordable: boolean; reason?: string; onUnlock; onClose })` — `Window name="unlock"`, заголовок «Заблокована ділянка · Ділянка N».
- Рядки (`strings.settlement`): `plot: 'Ділянка'`, `villageTitle: 'Село'` (заголовок замість `slotsTitle`, якщо той більше не потрібен), `unlockTitle: 'Розчистити ділянку'`, `unlockNote: 'Зарості прибирають за один хід — це будівельна дія ходу.'`, `upgradeSection: 'Покращення'`, `noUpgrade: 'Найвищий рівень'`.

- [ ] **Step 1: Write the failing tests**

`villageLayout.test.ts`:

```ts
it('16 ділянок, кожна один раз, у межах картини', () => {
  expect(VILLAGE_PLOTS.map((p) => p.slotIndex).sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  for (const p of VILLAGE_PLOTS) {
    expect(p.x).toBeGreaterThanOrEqual(0.08); expect(p.x).toBeLessThanOrEqual(0.92);
    expect(p.y).toBeGreaterThanOrEqual(0.1); expect(p.y).toBeLessThanOrEqual(0.9);
  }
});
it('ділянки не накладаються: відстань між центрами ≥ 0.1 ширини (з поправкою на 16:9)', () => { /* попарно: hypot(dx, dy * 9 / 16) >= 0.1 */ });
it('ратуша (ділянка 1) — у центрі', () => { expect(plotPosition(1)).toMatchObject({ x: 0.5 }); });
```

`assets.test.ts`:

```ts
it('без картинки — null, з картинкою — шлях до webp', () => {
  expect(settlementArtUrl('farm_1')).toBeNull();
  expect(settlementArtUrl('farm_1', new Set(['farm_1']))).toMatch(/assets\/images\/settlement\/farm_1\.webp$/);
});
```

E2E (`settlement.spec.ts`, нові й переписані тести; старі перевірки лишаються за змістом):
- стартовий стан: `Ділянка 1: Ратуша, рівень I`, `Ділянка 5: Вільна ділянка`, `Ділянка 6: Заблокована ділянка`; на сторінці немає `img` з `settlement/` у `src`;
- клавіатура: фокус на ділянці 2, `Enter` → вікно «Ферма · Рівень I»; `Escape` → вікно закрите, фокус знову на ділянці 2;
- свіжі дані: ділянка 3 → вікно → «Додати працівника: Лісопилка» → у вікні й у підписі ділянки `6/8`;
- малий екран (`page.setViewportSize({ width: 390, height: 844 })`): ділянка 5 видима, клік → вікно будівництва, «Будувати: Ринок» прокручується у видиму область (як нинішній тест малого екрана).
- решта тестів (`settlement`, `army`, `map`) — на новий шлях: `openPlot(page, 'slot-5')`, далі кнопки у вікні.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/config/content src/presentation` і `npx playwright test tests/e2e/settlement.spec.ts`
Expected: FAIL — модулів `villageLayout`, `settlementArtUrl` немає; e2e не знаходять `Ділянка …`.

- [ ] **Step 3: Implement** за Files та Interfaces. Вікно знесення й майстерні — наявні `DemolishWindow` і `WorkshopWindow`; кнопки у `BuildingWindow` закривають його й відкривають їх.

- [ ] **Step 4: Run checks**

Run: `npm run check` і `npx playwright test`
Expected: усе зелене.

- [ ] **Step 5: Browser check** (preview `eldarion-dev`, 1366 × 768 і 390 × 844): нова гра → «Поселення» → зелена галявина з ділянками-табличками; клік на ферму → вікно з працівниками й причиною «Потрібен вищий рівень фортеці»; клік на вільну ділянку → будівництво казарми → на ділянці табличка ⚔ рівня I.

- [ ] **Step 6: Commit**

```bash
git add src tests/e2e
git commit -m "feat(settlement): painted village screen with plot placeholders"
```

---

### Task 2: Промпти для села й документи

**Files:**
- Modify: `docs/ART_PROMPTS.md` (1.3: новий §6.7 «Екран поселення»; сцена «Ешфорд» у §6.3 — позначити, що це огляд, а для екрана — §6.7)
- Modify: `docs/ART_INVENTORY.md` (§2 — новий рядок про `public/assets/images/settlement/`; §4 «Чого бракує» — 29 зображень і тло; журнал)
- Modify: `docs/TECHNICAL_DESIGN.md` (1.14: §11 — екран поселення: `VillageView`, `villageLayout.ts`, `SETTLEMENT_ART`; журнал)
- Modify: `README.md` (рядок статусу: екран поселення — мальоване село; поки без картинок — заглушки)

**Interfaces:**
- Consumes: Task 1 — ключі картинок і координати ділянок.

- [ ] **Step 1: Write §6.7** — для кожного пункту промпт англійською + що додати/прибрати з блоку стилю §6.2:
  - **Налаштування:** Style Reference — `incoming-art/reference/cozy_village_style.webp` (сила Mid); тло — 16:9 (1472 × 832); будівлі й ділянки — 1:1; результати класти в `incoming-art/settlement/<ключ>.png`; нарізка фону — `tools/cutout-units.py` (без тіні знизу).
  - **Тло `village_bg`:** та сама сцена, що на референсі, але **без будівель**: частокіл колом із двома вежами, ворота знизу посередині, річка з містком і млиновим ставком у правому нижньому куті, ліс по краях, утоптана площа в центрі (під ратушу), стежки, і 15 порожніх трав'янистих галявин навколо площі в місцях з таблиці Task 1 (описати словами: «three clearings in the upper row, …»). Негатив додатково: `buildings, houses, huts, towers inside the walls, castle, keep, people`.
  - **Спільний блок будівлі:** `single isolated building, centered, standing on a small square patch of packed earth with a few tufts of grass, same high-angle three-quarter view as the village, plain light background, nothing else around` (і прибрати з блоку стилю ліс і стежки, як у §6.4).
  - **Рівні:** I — скромна дерев'яна, солом'яний дах; II — більша, кам'яний фундамент, гонтовий дах; III — кам'яно-дерев'яна, черепиця, синьо-золоті прапори з сонцем, багато деталей. Ратуша за рівнем фортеці — ті самі щаблі.
  - **Таблиця 29 рядків:** `town_hall_1..3`, `farm_1..3`, `sawmill_1..3`, `quarry_1..3`, `iron_mine_1..3`, `warehouse_1..3`, `barracks_1..3`, `forge_1..3`, `market_1..3`, `plot_empty`, `plot_locked` — кожен з коротким промптом (що на будівлі видно на цьому рівні).

- [ ] **Step 2: Update the other documents** за списком Files.

- [ ] **Step 3: Verify and commit**

Run: `npm run check` — зелене (документи не ламають збірку).

```bash
git add docs README.md
git commit -m "docs: art prompts for the painted village; village screen in the design docs"
```
