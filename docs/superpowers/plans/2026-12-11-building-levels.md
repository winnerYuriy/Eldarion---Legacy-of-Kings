# Рівні будівель і фортеця III — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** будівлі мають рівні I–III; покращення — будівельна дія ходу, рівень будівлі не вищий за рівень фортеці; покращення збільшує робочі місця, склад і ліміт ринку; житло ратуші росте з рівнем фортеці; перехід фортеці II → III стає доступним.

**Architecture:** `BuildingInstance.level` (за замовчуванням 1). Новий модуль `src/domain/construction/buildingLevels.ts` рахує ефективні характеристики будівлі за рівнем з одного блоку конфігурації `buildingLevels` (множники за рівнем) — решта коду (робочі місця, склад, житло, ринок, знесення) питає ці функції замість полів визначення. Дія `upgradeBuilding` у `construction.ts`, команда `UpgradeBuilding`, кнопка покращення на картці ділянки (до появи «мальованого села» в частині 3).

**Tech Stack:** TypeScript strict, Zod 4, React 19, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-settlement-growth-design.md` §7.2, §7.3 (ця частина); §7.1 — уже зроблено (план `2026-12-11-instant-construction.md`).

## Global Constraints

- Числа — точно зі специфікації §7.2:
  - ціна покращення до II — `ceil(B × 1.5)` кожного ресурсу + 20 каменю; до III — `ceil(B × 2.5)` + 40 каменю + 10 заліза (`B` — базова ціна будівлі);
  - робочі місця ×1 / ×1.5 / ×2 (ферма 10/15/20, лісопилка 8/12/16, каменоломня 6/9/12, шахта 6/9/12, кузня 4/6/8);
  - склад +100 / +200 / +300 кожного ресурсу;
  - ринок 50 / 75 / 100 за хід;
  - житло ратуші за рівнем фортеці I / II / III — 50 / 75 / 100 (IV — як III);
  - знесення повертає 50% усього вкладеного (база + покращення), з округленням вниз.
- Ратуша окремо не покращується. Казарма покращується вже зараз, але її ефекти (покращені воїни, найм до 40) — частина 4; до того покращення казарми нічого не дає.
- Покращення — будівельна дія ходу (`builtThisTurn`, I-28); невдала спроба хід не витрачає.
- Фортеця III: умови й ціна з `settlementTiers` (7 активних будівель, склад; 500/150/180/60), 13 ділянок, 10 відкритих; `construction.maxSettlementTier = 3`.
- Старі збереження: `level` за замовчуванням 1.
- Тексти — у `strings.uk.ts`; коміти з рядком `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; у кінці `npm run check` і `npx playwright test` — зелені.

## Review Focus

1. **Покращення понад рівень фортеці:** ферма II на фортеці I → `TIER_TOO_LOW`, хід не витрачено. Тест — Task 1.
2. **Покращення з працівниками:** працівники лишаються, нова межа робочих місць діє одразу; знесення покращеної будівлі повертає 50% від бази + покращення. Тест — Task 1.
3. **Склад рівня III і переповнення:** місткість росте одразу після покращення; знесення складу III зменшує місткість на 300. Тест — Task 1.
4. **Ринок після покращення в тому ж ході:** залишок ліміту = новий ліміт − уже продане цього ходу. Тест — Task 1.
5. **Старе збереження без `level`:** завантажується, усі будівлі рівня I. Тест — Task 2.

---

### Task 1: Доменні правила рівнів

**Files:**
- Create: `src/domain/construction/buildingLevels.ts`, `src/domain/construction/buildingLevels.test.ts`
- Modify: `src/domain/settlement/settlement.ts` (`level` у `buildingInstanceSchema`), `src/domain/settlement/initialSettlement.ts`
- Modify: `src/domain/config/gameConfig.ts` (поле `buildingLevels` у схемі конфігурації; перевірка: довжини масивів = `maxLevel`, множники ≥ 1)
- Create: `src/config/balance/buildingLevels.ts`; Modify: `src/config/balance/index.ts`, `src/config/balance/settlementTiers.ts` (`maxSettlementTier: 3`)
- Modify: `src/domain/construction/buildingDefinition.ts` (`upgradeable: z.boolean().default(true)`; ратуша в `buildings.ts` — `upgradeable: false`)
- Modify: `src/domain/construction/construction.ts` (`upgradeBuilding`, `demolishRefund` за вкладеним)
- Modify: `src/domain/settlement/capacity.ts`, `src/domain/settlement/operations.ts`, `src/domain/settlement/invariants.ts`, `src/domain/economy/market.ts` (брати характеристики з `buildingLevels.ts`)
- Modify: `src/domain/shared/errors.ts` (`MAX_LEVEL_REACHED`, `BUILDING_NOT_UPGRADEABLE`)
- Modify: усі літерали `BuildingInstance` у тестах і фікстурах (`level: 1`), які покаже typecheck
- Test: `src/domain/construction/buildingLevels.test.ts`, `src/domain/construction/construction.test.ts`

**Interfaces:**
- Produces (`buildingLevels.ts`):
  - `buildingLevelsSchema` = `z.object({ maxLevel: z.literal(3), workerFactor: z.array(z.number().min(1)), storageFactor: …, marketLimitFactor: …, housingFactorByTier: z.array(z.number().min(1)) /* довжина 4 */, upgradeCostFactor: z.array(z.number().min(1)) /* для рівнів 2..maxLevel */, upgradeExtraCost: z.array(resourceBundleSchema) })`; тип `BuildingLevels`.
  - Конфігурація `buildingLevels`: `{ maxLevel: 3, workerFactor: [1, 1.5, 2], storageFactor: [1, 2, 3], marketLimitFactor: [1, 1.5, 2], housingFactorByTier: [1, 1.5, 2, 2], upgradeCostFactor: [1.5, 2.5], upgradeExtraCost: [{ stone: 20 }, { stone: 40, iron: 10 }] }`.
  - `maxWorkersAt(definition: BuildingDefinition, level: number, config: GameConfig): number` — `floor(maxWorkers × workerFactor[level−1])`.
  - `storageBonusAt(definition, level, config): number` — `storageBonus × storageFactor[level−1]` (0, якщо бонусу немає).
  - `housingAt(definition, settlementTier: Tier, config): number` — `floor(housing × housingFactorByTier[tier−1])`.
  - `marketLimit(settlement: Settlement, config: GameConfig): number` — `limitPerResourcePerTurn × marketLimitFactor[рівень активного ринку − 1]`, округлення вниз; без ринку — базовий ліміт.
  - `upgradeCost(definition, targetLevel: 2 | 3, config): ResourceBundle` — `ceil(B × factor)` для кожного ресурсу з базової ціни + `upgradeExtraCost` (сума по ресурсах).
  - `investedCost(definition, level, config): ResourceBundle` — база + усі покращення до `level`.
  - `upgradeBuildingErrors(settlement, building: BuildingInstance, definition, config): DomainError[]` — без перевірки ресурсів і дії ходу: `BUILDING_NOT_UPGRADEABLE`, `MAX_LEVEL_REACHED`, `TIER_TOO_LOW` (`{ required: level+1, current: tier }`).
- Produces (`construction.ts`): `upgradeBuilding(settlement: Settlement, buildingId: Id, config: GameConfig): Result<Settlement>` — `ALREADY_BUILT_THIS_TURN` → `BUILDING_NOT_FOUND` / `BUILDING_NOT_ACTIVE` → `upgradeBuildingErrors` → ресурси; успіх: `level + 1`, ресурси списано, `builtThisTurn: true`. `demolishRefund(definition, level, config)` — 50% від `investedCost`, вниз.
- Produces: `BuildingInstance.level: number` (схема `z.number().int().min(1).max(3).default(1)`).

- [ ] **Step 1: Write the failing tests** — `buildingLevels.test.ts`:

```ts
it('робочі місця ферми 10/15/20, кузні 4/6/8', () => {
  expect([1, 2, 3].map((l) => maxWorkersAt(def('farm'), l, config))).toEqual([10, 15, 20]);
  expect([1, 2, 3].map((l) => maxWorkersAt(def('forge'), l, config))).toEqual([4, 6, 8]);
});
it('склад +100/+200/+300; житло ратуші 50/75/100/100 за рівнем фортеці', () => {
  expect([1, 2, 3].map((l) => storageBonusAt(def('warehouse'), l, config))).toEqual([100, 200, 300]);
  expect([1, 2, 3, 4].map((t) => housingAt(def('town_hall'), t as Tier, config))).toEqual([50, 75, 100, 100]);
});
it('ціна покращення ферми (80/30): до II — 120/45 + 20 каменю; до III — 200/75 + 40 каменю + 10 заліза', () => {
  expect(upgradeCost(def('farm'), 2, config)).toEqual({ gold: 120, wood: 45, stone: 20 });
  expect(upgradeCost(def('farm'), 3, config)).toEqual({ gold: 200, wood: 75, stone: 40, iron: 10 });
});
it('вкладено у ферму III: 400/150/60/10', () => {
  expect(investedCost(def('farm'), 3, config)).toEqual({ gold: 400, wood: 150, stone: 60, iron: 10 });
});
```

`construction.test.ts` — новий `describe('upgradeBuilding (I-28, §7.2)')`:
  - ферма на фортеці I → `TIER_TOO_LOW`, `builtThisTurn` лишається `false`;
  - фортеця II (фікстура: `{ ...rich(start()), tier: 2 }`): ферма `building-2` → `level: 2`, ресурси −120/−45/−20, `builtThisTurn: true`; друге покращення цього ходу → `ALREADY_BUILT_THIS_TURN`;
  - ферма II з 10 працівниками: можна призначити ще 5 (`assignWorkersToBuilding` ok до 15), 16-й → `WORKER_CAPACITY_EXCEEDED`;
  - ратуша → `BUILDING_NOT_UPGRADEABLE`; ферма III на фортеці III → `MAX_LEVEL_REACHED`;
  - склад III: `storageCapacity(...).wood` = 100 + 300; знесення ферми II повертає `floor(0.5 × (80+120))` = 100 золота й `floor(0.5 × 75)` = 37 деревини, 10 каменю;
  - ринок II на фортеці II: `remainingTradeLimit` після продажу 50 їжі = 25;
  - фортеця II → III: багата фортеця II з 7 активними будівлями й складом → `tier: 3`, 13 ділянок, 10 відкритих; далі `MAX_TIER_REACHED` (IV — поза грою).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/construction`
Expected: FAIL — модуля `buildingLevels` немає, `upgradeBuilding` не експортовано.

- [ ] **Step 3: Implement** за Files та Interfaces. Усі місця з `definition.maxWorkers`, `storageBonus`, `housing`, `limitPerResourcePerTurn` у `src/domain` переходять на функції `buildingLevels.ts` (крім перевірки стартового стану в `gameConfig.ts`, яка лишається на рівні I).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/domain`
Expected: PASS.

- [ ] **Step 5: Commit**

Typecheck у шарах Application/Presentation може падати до Task 2.

```bash
git add src/domain src/config tests/fixtures
git commit -m "feat(construction): building levels I-III and fortress tier III"
```

---

### Task 2: Команда, запит поселення й кнопка покращення

**Files:**
- Modify: `src/application/commands/commands.ts` (команда `UpgradeBuilding { settlementId, buildingId }`)
- Modify: `src/application/queries/settlementView.ts`
- Modify: `src/presentation/settlement/SlotCard.tsx`, `src/presentation/settlement/SettlementPanel.tsx`, `src/presentation/settlement/BuildWindow.tsx` (лише якщо показує `maxWorkers` — брати рівень I), `src/config/content/strings.uk.ts`, `src/app/styles.css`
- Test: `tests/integration/constructionTurns.test.ts`, `tests/integration/campaignTurns.test.ts` (старе збереження без `level`)

**Interfaces:**
- Consumes: Task 1 — `upgradeBuilding`, `upgradeCost`, `upgradeBuildingErrors`, `maxWorkersAt`, `storageBonusAt`, `marketLimit`.
- Produces:
  - `SlotBuildingView.level: number`, `SlotBuildingView.maxWorkers` — за рівнем;
  - `SlotBuildingView.upgrade: BuildingUpgradeView | null` (null — ратуша або рівень 3), де `BuildingUpgradeView = { targetLevel: 2 | 3; cost: ResourceBundle; missing: ResourceBundle; available: boolean; blockedBy: readonly DomainErrorCode[]; effects: readonly { kind: 'workers' | 'storage' | 'market'; from: number; to: number }[] }`; `blockedBy` містить `ALREADY_BUILT_THIS_TURN`, `TIER_TOO_LOW`, `INSUFFICIENT_RESOURCES`;
  - `SettlementView.market.limit` — `marketLimit(...)`;
  - рядки: `strings.settlement.level = 'Рівень'`, `strings.settlement.levelNames = { 1: 'I', 2: 'II', 3: 'III' }`, `strings.settlement.upgradeBuilding = 'Покращити'`, `strings.settlement.upgradeEffects = { workers: 'Робочих місць', storage: 'Склад', market: 'Ліміт ринку' }`, `strings.errors.MAX_LEVEL_REACHED = 'Найвищий рівень'`, `strings.errors.BUILDING_NOT_UPGRADEABLE = 'Ця будівля росте разом із фортецею'`, `strings.errors.TIER_TOO_LOW` — наявний текст.
  - Картка будівлі: підпис рівня `Рівень II` (`data-level="2"`); кнопка `⬆ Покращити · <ціна>` з `aria-label="Покращити: <назва>"`, вимкнена з `title` = причина (перша з `blockedBy`) і, коли доступна, `title` з ефектами («Робочих місць: 10 → 15»).

- [ ] **Step 1: Write the failing integration tests**

```ts
it('покращення ферми на фортеці II: рівень II, 15 робочих місць; хід використано', () => {
  const start = createInitialGameState(config);
  const fort = { ...start.settlements[0]!, tier: 2 as const, resources: { gold: 900, wood: 200, stone: 200, iron: 50, food: 200 } };
  const session = createGameSession(config, { ...start, settlements: [fort] });
  expect(session.execute({ type: 'UpgradeBuilding', settlementId: FORT, buildingId: 'building-2' }).ok).toBe(true);
  const farm = getSettlementView(session.getSnapshot().state, FORT, config)!.slots[1]!.building!;
  expect(farm).toMatchObject({ level: 2, maxWorkers: 15 });
  expect(farm.upgrade?.blockedBy).toContain('ALREADY_BUILT_THIS_TURN');
});

it('на фортеці I покращення ферми недоступне: TIER_TOO_LOW у запиті', () => {
  const view = getSettlementView(createGameSession(config).getSnapshot().state, FORT, config)!;
  expect(view.slots[1]!.building!.upgrade).toMatchObject({ targetLevel: 2, available: false });
  expect(view.slots[1]!.building!.upgrade!.blockedBy).toContain('TIER_TOO_LOW');
  expect(view.slots[0]!.building!.upgrade).toBeNull(); // ратуша
});
```

Старе збереження: стан, де з кожної будівлі прибрано `level`, проходить `gameStateSchema.parse`, і всі будівлі мають `level: 1`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration`
Expected: FAIL — `UpgradeBuilding` невідома команда / `level` undefined.

- [ ] **Step 3: Implement** за Files та Interfaces.

- [ ] **Step 4: Run checks**

Run: `npm run check`
Expected: усе зелене.

- [ ] **Step 5: Commit**

```bash
git add src tests/integration
git commit -m "feat(settlement): upgrade buildings from the slot card"
```

---

### Task 3: Браузерний тест і документи

**Files:**
- Modify: `tests/e2e/helpers.ts` (перенести `reloadWith` з `campaign.spec.ts` як експортовану `reloadWithAutosave(page, change)`; там же — `newCampaign(page)`), `tests/e2e/campaign.spec.ts` (вживати їх)
- Modify: `tests/e2e/settlement.spec.ts` (новий тест)
- Modify: `docs/GAME_BALANCE.md` (1.11: новий §5.5 «Рівні будівель» з таблицею §7.2 специфікації і ціною покращення; §5.3 склад за рівнем; §5.4 ліміт ринку за рівнем; §3.1/§3.2 житло ратуші за рівнем фортеці; §4.2 повернення від усього вкладеного; §6 — переходи I → II і II → III доступні, IV лишається в конфігурації; журнал)
- Modify: `docs/OPEN_QUESTIONS.md` (I-28 «Оновлено»: `GAME_BALANCE.md` 1.11)
- Modify: `docs/TECHNICAL_DESIGN.md` (1.13: `BuildingInstance.level`, `buildingLevels`, команда `UpgradeBuilding`)
- Modify: `README.md` (рядок статусу: будівлі мають три рівні; фортеця росте до рівня III)

- [ ] **Step 1: Write the E2E test**

```ts
test('покращення ферми на фортеці II: рівень II і 15 робочих місць (I-28)', async ({ page }) => {
  await newCampaign(page); // як у campaign.spec: нова гра + закрити вступ
  await page.getByRole('button', { name: 'Завершити хід' }).click();
  await reloadWithAutosave(page, (state) => {
    const fort = (state as { settlements: { tier: number; resources: Record<string, number> }[] }).settlements[0]!;
    fort.tier = 2;
    fort.resources = { gold: 900, wood: 200, stone: 200, iron: 50, food: 200 };
  });
  await page.getByRole('tab', { name: /Поселення/ }).click();
  await page.getByRole('button', { name: 'Покращити: Ферма' }).click();
  await expect(slot(page, 'slot-2')).toHaveAttribute('data-level', '2');
  await expect(slot(page, 'slot-2')).toContainText('10/15');
  await expect(page.getByRole('button', { name: 'Покращити: Лісопилка' })).toHaveAttribute('title', /Цього ходу вже будували/);
});
```

- [ ] **Step 2: Run E2E**

Run: `npx playwright test`
Expected: усі проходять (51).

- [ ] **Step 3: Update documents** за списком Files.

- [ ] **Step 4: Browser check** (preview `eldarion-dev`): на фортеці I кнопка «Покращити» вимкнена з причиною про рівень фортеці; після правки автозбереження на рівень II — ферма покращується, межа працівників 15.

- [ ] **Step 5: Final verification and commit**

Run: `npm run check` і `npx playwright test` — зелені.

```bash
git add tests/e2e docs README.md
git commit -m "docs: building levels and fortress tier III (I-28); e2e for a farm upgrade"
```
