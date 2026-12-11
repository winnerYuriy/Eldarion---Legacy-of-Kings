# Миттєве будівництво — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** будівлі, розчистка ділянок і підвищення фортеці відбуваються одразу, якщо вистачає ресурсів; одна така дія на поселення за хід; будівельна черга й час будівництва зникають.

**Architecture:** у `Settlement` з'являється позначка `builtThisTurn`; доменні функції `construction.ts` перевіряють і ставлять її, а `endPlayerTurn` скидає. Стара черга `constructionQueue` лишається в схемі лише для старих збережень: на старті сесії `finishQueuedConstruction` добудовує все з неї. Запити й UI втрачають чергу й час, натомість показують, чи доступне будівництво цього ходу.

**Tech Stack:** TypeScript strict, Zod 4, React 19, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-settlement-growth-design.md` (§7.1 — ця частина; §11 — порядок частин).

## Global Constraints

- Усі тексти UI — у `src/config/content/strings.uk.ts`, українською.
- Доменний шар чистий: без випадковості, без мутацій (тести використовують `deepFreeze`).
- Старі збереження мають завантажуватися (схеми — `.default()` для нових полів).
- Знесення — не будівельна дія, лишається миттєвим і необмеженим.
- Ліміти «по одній на поселення» й вимоги до підвищення фортеці не змінюються.
- Перевірка в кінці: `npm run check` і `npx playwright test` — усе зелене.
- Коміти закінчуються рядком `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Невдала дія не витрачає хід:** будівництво без ресурсів чи на зайнятій ділянці лишає `builtThisTurn = false`. Тест — Task 1.
2. **Після «Завершити хід» можна будувати знову.** Тест — Task 2.
3. **Підвищення фортеці — теж дія хода:** після нього розчистка цього ж ходу відмовляє з `ALREADY_BUILT_THIS_TURN`, а нові ділянки рівня відкриваються одразу. Тест — Task 1.
4. **Старе збереження з повною чергою** (будівля + розчистка + підвищення) завантажується: усе добудовано, ділянка з оплаченою розчисткою не відкривається вдруге «безкоштовно», черга порожня. Тест — Task 3.
5. **Знесення й повторне будівництво в тому ж ході:** знесення дозволене після будівництва, але нова будівля на звільненій ділянці цього ходу — ні. Тест — Task 1.

---

### Task 1: Доменні правила миттєвого будівництва

**Files:**
- Modify: `src/domain/settlement/settlement.ts` (поле `builtThisTurn`; `constructionQueue` без `.max(3)`, з `.default([])`, коментар «лише старі збереження»)
- Modify: `src/domain/settlement/initialSettlement.ts` (`builtThisTurn: false`)
- Modify: `src/domain/construction/buildingDefinition.ts` (прибрати `buildTime`, додати `buildable: z.boolean().default(true)`)
- Modify: `src/domain/construction/settlementTier.ts` (прибрати `time` з `tierUpgradeSchema` і `slotUnlockSchema`)
- Modify: `src/domain/construction/constructionRules.ts` (прибрати `maxQueueLength`)
- Modify: `src/config/balance/buildings.ts`, `src/config/balance/settlementTiers.ts` (прибрати час і `maxQueueLength`; ратуші — `buildable: false`)
- Modify: `src/domain/construction/construction.ts`
- Modify: `src/domain/shared/errors.ts` (додати `ALREADY_BUILT_THIS_TURN`; прибрати `SLOT_UNLOCK_ALREADY_QUEUED`, `UPGRADE_ALREADY_QUEUED`; `QUEUE_FULL` лишається — його вживають майстерні)
- Modify: `src/domain/settlement/invariants.ts` (замість `checkConstructionQueue` — інваріант «черга порожня й усі будівлі активні»)
- Test: `src/domain/construction/construction.test.ts` (переписати блоки `startConstruction`, `progressConstruction`, `unlockSlot`, `upgradeSettlement`), `src/domain/settlement/settlement.test.ts` (фікстура з `constructing` → активна будівля без черги), `tests/fixtures/*` (якщо там є `constructionQueue`/`buildTime`)

**Interfaces:**
- Produces:
  - `Settlement.builtThisTurn: boolean` (схема: `z.boolean().default(false)`).
  - `constructBuilding(settlement: Settlement, slotId: Id, definitionId: Id, buildingId: Id, config: GameConfig): Result<Settlement>` — замінює `startConstruction`; будівля одразу `{ status: 'active', turnsRemaining: 0 }`.
  - `unlockSlot(settlement, slotId, config): Result<Settlement>` — ділянка одразу `unlocked: true`; `slotUnlocksThisTier + 1`.
  - `upgradeSettlement(settlement, config): Result<Settlement>` — одразу застосовує новий рівень (наявний `applyTierUpgrade`).
  - `UpgradeRequirementStatus` без поля `time`.
  - `BuildingDefinition.buildable: boolean`.
  - Код помилки `'ALREADY_BUILT_THIS_TURN'`.

- [ ] **Step 1: Write the failing tests** у `construction.test.ts` (хелпери `start`, `rich`, `value`, `errorCode` — наявні; `advance` прибрати):

```ts
describe('constructBuilding (миттєве будівництво)', () => {
  it('казарма одразу активна, ресурси списані, хід використано', () => {
    const after = value(constructBuilding(start(), 'slot-5', 'barracks', 'bld-1', config));
    expect(after.resources).toEqual({ gold: 360, wood: 50, stone: 50, iron: 35, food: 180 });
    expect(after.buildings.at(-1)).toEqual({ id: 'bld-1', definitionId: 'barracks', slotId: 'slot-5', status: 'active', turnsRemaining: 0 });
    expect(after.builtThisTurn).toBe(true);
    expect(checkSettlementInvariants(after, config)).toEqual([]);
  });

  it('друге будівництво цього ходу — ALREADY_BUILT_THIS_TURN', () => {
    const once = value(constructBuilding(rich(start()), 'slot-5', 'warehouse', 'bld-1', config));
    expect(errorCode(constructBuilding(once, 'slot-6', 'farm', 'bld-2', config))).toBe('ALREADY_BUILT_THIS_TURN');
  });

  it('невдала спроба не витрачає хід', () => {
    const poor = { ...start(), resources: { ...start().resources, wood: 49 } };
    expect(errorCode(constructBuilding(poor, 'slot-5', 'barracks', 'bld-1', config))).toBe('INSUFFICIENT_RESOURCES');
    expect(value(constructBuilding(start(), 'slot-5', 'barracks', 'bld-1', config)).builtThisTurn).toBe(true);
  });

  it('ратушу не будують', () => {
    expect(errorCode(constructBuilding(rich(start()), 'slot-5', 'town_hall', 'bld-1', config))).toBe('BUILDING_NOT_BUILDABLE');
  });

  it('знесення після будівництва дозволене, але нова будівля цього ходу — ні', () => {
    const built = value(constructBuilding(rich(start()), 'slot-5', 'warehouse', 'bld-1', config));
    const freed = value(demolishBuilding(built, 'bld-1', config)).settlement;
    expect(freed.builtThisTurn).toBe(true);
    expect(errorCode(constructBuilding(freed, 'slot-5', 'farm', 'bld-2', config))).toBe('ALREADY_BUILT_THIS_TURN');
  });
});

describe('unlockSlot (миттєва розчистка)', () => {
  it('ділянка одразу відкрита, ціна наступної зростає, хід використано', () => {
    const after = value(unlockSlot(rich(start()), 'slot-6', config));
    expect(after.slots[5]?.unlocked).toBe(true);
    expect(after.slotUnlocksThisTier).toBe(1);
    expect(after.builtThisTurn).toBe(true);
    expect(errorCode(unlockSlot(after, 'slot-7', config))).toBe('ALREADY_BUILT_THIS_TURN');
  });
});

describe('upgradeSettlement (миттєве підвищення)', () => {
  it('рівень II одразу: 10 ділянок, відкрито 7; розчистка цього ж ходу — ні', () => {
    const ready = rich(withActiveBuilding(start(), 'barracks', 'slot-5')); // ратуша, ферма, лісопилка, каменоломня, казарма
    const after = value(upgradeSettlement(ready, config));
    expect(after.tier).toBe(2);
    expect(after.slots).toHaveLength(10);
    expect(after.slots.filter((s) => s.unlocked)).toHaveLength(7);
    expect(errorCode(unlockSlot(after, 'slot-8', config))).toBe('ALREADY_BUILT_THIS_TURN');
  });
});
```

Тести, що перевіряли `QUEUE_FULL`, `SLOT_UNLOCK_ALREADY_QUEUED`, `UPGRADE_ALREADY_QUEUED` і `progressConstruction`, — видалити.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/construction`
Expected: FAIL — `constructBuilding` не експортовано.

- [ ] **Step 3: Implement** зміни з розділу Files. У `construction.ts`:
  - спільна перевірка `alreadyBuilt(settlement): DomainError | null` на початку `constructBuilding`, `unlockSlot`, `upgradeSettlement` замість `queueFull`;
  - `constructBuilding` відмовляє `BUILDING_NOT_BUILDABLE`, якщо `definition.buildable === false` (новий код помилки в `errors.ts`; текст — у Task 2);
  - `builtThisTurn: true` ставиться лише в успішному результаті;
  - `unlockQueuedFor` і `progressConstruction` прибрати; `applyTierUpgrade` лишається приватною й більше не дивиться на чергу.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/domain`
Expected: PASS (усі доменні тести).

- [ ] **Step 5: Commit**

Typecheck (`npm run typecheck`) у цьому коміті ще падає в шарах Application і Presentation — їх виправляє Task 2. Доменні тести мають бути зелені.

```bash
git add src/domain src/config tests/fixtures
git commit -m "feat(construction): instant building, one construction action per turn"
```

---

### Task 2: Хід, команди, запити й екран поселення

**Files:**
- Modify: `src/application/commands/commands.ts` (тип команди `StartConstruction` лишається, викликає `constructBuilding`)
- Modify: `src/application/turn/endTurn.ts` (прибрати `progressConstruction` і `completedConstruction` зі звіту; скидати `builtThisTurn: false` разом із `marketTradedThisTurn: {}`)
- Modify: `src/application/queries/settlementView.ts`
- Modify: `src/presentation/settlement/SidePanels.tsx`, `SettlementPanel.tsx`, `SlotCard.tsx`, `BuildWindow.tsx`, `src/presentation/map/MapPanel.tsx`, `src/presentation/screens/CampaignScreen.tsx`
- Modify: `src/config/content/strings.uk.ts`
- Test: `tests/integration/constructionTurns.test.ts`, `tests/integration/armyTurns.test.ts`, `src/presentation/settlement/format.test.ts`

**Interfaces:**
- Consumes: Task 1 — `constructBuilding`, `builtThisTurn`, `ALREADY_BUILT_THIS_TURN`, `buildable`.
- Produces:
  - `SettlementView.constructionAvailable: boolean` (= `!settlement.builtThisTurn`); з `SettlementView` прибрано `queue`, `queueLimit`, `queueFull`.
  - `BuildOptionView` без `buildTime`; у `blockedBy` — `'ALREADY_BUILT_THIS_TURN'`, коли будівництво цього ходу вже було. Фільтр опцій — `definition.buildable`.
  - `SlotView.unlockQueued` прибрано; `building.status`/`turnsRemaining` прибрано з `SlotView`.
  - `UpgradeView` без `time` і `queued`; `canStart` враховує `constructionAvailable`.
  - `unlock.affordable` враховує `constructionAvailable`.
  - `SettlementTurnReport` без `completedConstruction`; тип `CompletedTask` і проп `describeTask` прибрано.
  - Рядки: `strings.settlement.constructionReady = 'Цього ходу можна звести одну споруду.'`, `strings.settlement.constructionUsed = 'Цього ходу вже будували — наступна споруда з нового ходу.'`, `strings.errors.ALREADY_BUILT_THIS_TURN = 'Цього ходу вже будували: одна споруда за хід'`, `strings.errors.BUILDING_NOT_BUILDABLE = 'Цю споруду не будують'`. Прибрати `queueTitle`, `queueEmpty`, `queueUnlock`, `queueUpgrade`, `upgradeQueued`, `constructing`, `unlockQueued`, `buildTime`, `reportCompleted` і тексти видалених помилок.

- [ ] **Step 1: Write the failing integration tests** у `constructionTurns.test.ts` (замінити перші два тести):

```ts
it('казарма активна одразу; найм доступний того ж ходу; наступного ходу можна будувати знову', () => {
  const session = createGameSession(withoutCampaignPressure(config));
  expect(session.execute({ type: 'StartConstruction', settlementId: FORT, slotId: 'slot-5', definitionId: 'barracks' }).ok).toBe(true);
  const view = getSettlementView(session.getSnapshot().state, FORT, config)!;
  expect(view.slots[4]?.building?.definitionId).toBe('barracks');
  expect(view.constructionAvailable).toBe(false);
  expect(view.army.recruitOptions.find((o) => o.unitTypeId === 'militia')?.available).toBe(true);
  const second = session.execute({ type: 'UnlockSlot', settlementId: FORT, slotId: 'slot-6' });
  expect(second.ok ? null : second.errors[0].code).toBe('ALREADY_BUILT_THIS_TURN');
  expect(endTurnClosingEvents(session).ok).toBe(true);
  expect(getSettlementView(session.getSnapshot().state, FORT, config)!.constructionAvailable).toBe(true);
});

it('ферма, збудована цього ходу, з працівниками дає їжу вже в цьому ході', () => {
  const session = createGameSession(withoutCampaignPressure(config));
  const run = (c: object) => expect(session.execute({ settlementId: FORT, ...c }).ok).toBe(true);
  run({ type: 'StartConstruction', slotId: 'slot-5', definitionId: 'farm' });
  const farm = session.getSnapshot().state.settlements[0]!.buildings.at(-1)!;
  run({ type: 'AssignWorker', buildingId: farm.id, count: 2 });
  const report = endTurnClosingEvents(session);
  expect(report.ok && report.value.settlements[FORT]?.economy.food.produced).toBe(24); // 10 + 2 працівників × 2
});

it('шлях до рівня II за 3 ходи: казарма → підвищення → ринок', () => {
  const session = createGameSession(withoutCampaignPressure(config));
  const run = (c: object) => expect(session.execute({ settlementId: FORT, ...c }).ok).toBe(true);
  run({ type: 'StartConstruction', slotId: 'slot-5', definitionId: 'barracks' });
  endTurnClosingEvents(session);
  run({ type: 'UpgradeSettlement' });
  const tier2 = getSettlementView(session.getSnapshot().state, FORT, config)!;
  expect(tier2.tier).toBe(2);
  expect(tier2.slots.filter((slot) => slot.state !== 'locked')).toHaveLength(7);
  endTurnClosingEvents(session);
  run({ type: 'StartConstruction', slotId: 'slot-6', definitionId: 'market' });
  expect(getSettlementView(session.getSnapshot().state, FORT, config)!.market.active).toBe(true);
});
```

Стартова ферма має 10 працівників (20 їжі), тож 24 — це +4 від нової ферми. Якщо ресурсів на шлях до рівня II не вистачає, дати їх через `withoutCampaignPressure`-подібну конфігурацію або стартові ресурси сценарію в тесті (як у нинішньому тесті «повний шлях до рівня II»). У `armyTurns.test.ts` прибрати цикл з трьох ходів після будівництва казарми.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration`
Expected: FAIL — `constructionAvailable` undefined / друга дія не відмовляє.

- [ ] **Step 3: Implement** зміни з Files та Interfaces. UI:
  - `QueuePanel` → замінити компонентом `ConstructionStatus({ view })`: один рядок `constructionReady`/`constructionUsed`, атрибут `data-construction={available ? 'ready' : 'used'}`; стоїть над сіткою ділянок у `SettlementPanel`.
  - `BuildWindow`: прибрати рядок часу; кнопки недоступні з причиною `ALREADY_BUILT_THIS_TURN`.
  - `SlotCard`: прибрати гілку «будується» й «розчищається».
  - `UpgradePanel`: прибрати `⏳ {time}` і гілку `queued`.
  - `TurnReportPanel`, `MapPanel`, `CampaignScreen`: прибрати `describeTask` і рядок «Завершено».

- [ ] **Step 4: Run checks**

Run: `npm run check`
Expected: lint, typecheck, усі тести, збірка — зелені.

- [ ] **Step 5: Commit**

```bash
git add src tests/integration
git commit -m "feat(settlement): no construction queue; one build per turn in views and UI"
```

---

### Task 3: Старі збереження з чергою

**Files:**
- Modify: `src/domain/construction/construction.ts` (нова функція)
- Modify: `src/application/session/gameSession.ts` (застосувати на старті сесії)
- Test: `src/domain/construction/construction.test.ts`, `tests/integration/campaignTurns.test.ts` (поруч із тестом «старе збереження без campaign»)

**Interfaces:**
- Produces: `finishQueuedConstruction(settlement: Settlement, config: GameConfig): Settlement` — застосовує всі завдання `constructionQueue` по порядку (будівля → `active`, `turnsRemaining: 0`; розчистка → `unlocked: true`; підвищення → `applyTierUpgrade`, яка пропускає ділянки з розчисткою, що стоїть у черзі далі), повертає `constructionQueue: []`, `builtThisTurn: false`.
- `createGameSession` стартує з `startCampaign(withFinishedConstruction(initialState, config), config)`, де `withFinishedConstruction` — локальна функція, що проганяє всі поселення.

- [ ] **Step 1: Write the failing tests**

```ts
it('стара черга: будівля, розчистка й підвищення добудовуються; оплачена ділянка не відкривається двічі', () => {
  const base = rich(withActiveBuilding(start(), 'barracks', 'slot-5'));
  const legacy: Settlement = {
    ...base,
    slots: base.slots.map((slot) => (slot.id === 'slot-6' ? { ...slot, unlocked: true, buildingId: 'bld-9' } : slot)),
    buildings: [...base.buildings, { id: 'bld-9', definitionId: 'warehouse', slotId: 'slot-6', status: 'constructing', turnsRemaining: 1 }],
    constructionQueue: [
      { kind: 'build', buildingId: 'bld-9', turnsRemaining: 1 },
      { kind: 'unlockSlot', slotId: 'slot-7', turnsRemaining: 1 },
      { kind: 'upgradeTier', targetTier: 2, turnsRemaining: 4 },
    ],
  };
  const done = finishQueuedConstruction(legacy, config);
  expect(done.constructionQueue).toEqual([]);
  expect(done.buildings.find((b) => b.id === 'bld-9')).toMatchObject({ status: 'active', turnsRemaining: 0 });
  expect(done.tier).toBe(2);
  expect(done.slots.find((s) => s.id === 'slot-7')?.unlocked).toBe(true);
  expect(done.slots.filter((s) => s.unlocked)).toHaveLength(7);
  expect(checkSettlementInvariants(done, config)).toEqual([]);
});
```

Порядок застосування повторює стару чергу: розчистка slot-7 іде до підвищення, тож підвищення відкриває 7 ділянок, рахуючи вже відкриту slot-7.

Інтеграційний тест: стан з такою чергою, переданий у `createGameSession`, дає знімок без черги й з активною будівлею.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/construction tests/integration/campaignTurns.test.ts`
Expected: FAIL — `finishQueuedConstruction` не експортовано.

- [ ] **Step 3: Implement** `finishQueuedConstruction` і виклик у `createGameSession`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat(save): finish queued construction from old saves on load"
```

---

### Task 4: Браузерні тести й документи

**Files:**
- Modify: `tests/e2e/settlement.spec.ts` (тест «казарма будується 3 ходи…» → «казарма з'являється одразу; друга споруда цього ходу недоступна»; розчистка — ділянка одразу «порожня»), `tests/e2e/army.spec.ts` (`campaignWithBarracks` без трьох ходів)
- Modify: `docs/GAME_BALANCE.md` (версія 1.10: §4.1 без часу й черги, §5 без стовпця «Час», §5.2 → «Будівництво за хід», §6 без часу; журнал змін)
- Modify: `docs/OPEN_QUESTIONS.md` (новий пункт **I-28 «Ріст поселення»**, ✅ 2026-12-11: рішення власника зі специфікації §5, посилання на специфікацію; зведена таблиця; версія 1.14)
- Modify: `docs/TECHNICAL_DESIGN.md` (версія 1.12: `Settlement.builtThisTurn`, черга — лише для старих збережень, §8 без кроку будівельної черги)
- Modify: `docs/SCENARIO_01.md` (версія 1.6: примітка в §8 «Очікуваний темп» — будівлі тепер миттєві, числа місії не змінюються, рішення власника)
- Modify: `README.md` (рядок статусу: будівлі з'являються одразу, одна за хід)

- [ ] **Step 1: Update E2E tests.** Новий тест:

```ts
test('казарма з\'являється одразу; друга споруда цього ходу недоступна', async ({ page }) => {
  // Будувати → Казарма; slot-5 має ім'я «Слот 5: Казарма» без «Завершити хід»;
  // [data-construction=used] видно; у вікні будівництва slot-6 після розчистки кнопки вимкнені;
  // «Завершити хід» → [data-construction=ready].
});
```

- [ ] **Step 2: Run E2E**

Run: `npx playwright test`
Expected: усі тести проходять (зараз 50; нові замінюють старі).

- [ ] **Step 3: Update documents** за списком Files. GAME_BALANCE §5.2 — новий текст правил:

```
### 5.2. Будівництво за хід `[I-28]`
- Будівельна дія — нова будівля, розчистка ділянки або підвищення рівня фортеці.
- За хід поселення — одна будівельна дія. Лічильник скидається на початку нового ходу.
- Ресурси списуються, і результат діє одразу: будівля активна цього ж ходу й виробляє в економічній фазі цього ходу.
- Невдала спроба (бракує ресурсів, ділянка зайнята) хід не витрачає.
- Знесення — не будівельна дія.
```

- [ ] **Step 4: Final verification**

Run: `npm run check` і `npx playwright test`
Expected: усе зелене.

- [ ] **Step 5: Browser check** (preview `eldarion-dev`): нова гра → поселення → збудувати казарму → вона одразу на ділянці; кнопки будівництва вимкнені з поясненням; «Завершити хід» → знову доступні.

- [ ] **Step 6: Commit**

```bash
git add tests/e2e docs README.md
git commit -m "docs: instant construction rules (I-28); e2e for one build per turn"
```
