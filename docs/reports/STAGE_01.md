# Звіт: Етап 1 — Доменне ядро

**Дата:** 2026-12-01
**Виконавець:** Claude Code (за роадмапом — Codex; власник доручив етап Claude Code)
**Гілка:** `stage-01-domain-core`
**Статус:** усі критерії приймання виконано; гілка очікує рев'ю та злиття в `main`.

## 1. Результат

Реалізовано доменне ядро без UI і без логіки ходу:

- **Shared:**
  - `Result<T>` і доменні помилки з машинними кодами;
  - утиліта округлення (`roundHalfUp`, `floorSafe`, `ceilSafe`) з компенсацією похибки чисел з рухомою комою;
  - базові Zod-схеми (`Id`, цілі невід'ємні числа, рівень, позиція).
- **Ресурси:** `ResourceBundle` (частковий набір) і `ResourceStock` (повний запас). Операції:
  - атомарне списання `spendResources`;
  - додавання з місткістю й надлишком `addResources`;
  - `canAfford`, `missingResources`, `scaleBundle`.
- **Населення:** `Population` з інваріантом `civilians = unemployed + assigned`; призначення й звільнення працівників з перевіркою вільних мешканців і місткості будівлі.
- **Поселення:**
  - схеми `Settlement`, `BuildingSlot`, `BuildingInstance` і черг (будівництво, спорядження, найм) за контрактом `TECHNICAL_DESIGN.md` §6;
  - операції `placeBuildingInSlot`, `assignWorkersToBuilding`, `unassignWorkersFromBuilding`;
  - повна перевірка інваріантів `checkSettlementInvariants`.
- **Визначення:** `BuildingDefinition`, `SettlementTier`, `SlotUnlock`, `EquipmentDefinition`, `UnitDefinition`, `UnitStack`, `ResourceDefinition` — усе як Zod-схеми з типами через `z.infer` (P-04).
- **Конфігурації** в `src/config/balance/`:
  - ресурси, 9 будівель, 4 рівні поселення, відкриття слотів, 6 рецептів, 6 юнітів;
  - стартове поселення за `GAME_BALANCE.md` 1.2 і `SCENARIO_01.md`.
- **Валідація конфігурації** `validateGameConfig` перевіряє:
  - структуру;
  - унікальність ID;
  - посилання між сутностями;
  - наявність усіх ресурсів;
  - рівні й слоти;
  - стартові працівників, житло та ліміт будівель.
  
  `loadGameConfig` в Infrastructure зупиняє запуск з `GameConfigError`, якщо конфігурація некоректна.
- **Фабрика стартового стану** `createInitialSettlement` з детермінованими ID.

## 2. Змінені файли

**Нові — домен:**
- `src/domain/shared/` — `errors.ts`, `result.ts`, `rounding.ts`, `schema.ts`
- `src/domain/economy/` — `resources.ts`, `resourceDefinition.ts`
- `src/domain/population/population.ts`
- `src/domain/construction/` — `buildingDefinition.ts`, `settlementTier.ts`
- `src/domain/army/` — `equipmentDefinition.ts`, `unitDefinition.ts`, `unitStack.ts`
- `src/domain/settlement/` — `settlement.ts`, `operations.ts`, `invariants.ts`, `initialSettlement.ts`
- `src/domain/config/gameConfig.ts`

**Нові — конфігурації та інфраструктура:**
- `src/config/balance/` — `economy.ts`, `buildings.ts`, `settlementTiers.ts`, `army.ts`, `startingSettlement.ts`, `index.ts`
- `src/infrastructure/config/loadGameConfig.ts`

**Нові — тести:**
- `src/domain/shared/rounding.test.ts`
- `src/domain/economy/resources.test.ts`
- `src/domain/population/population.test.ts`
- `src/domain/config/gameConfig.test.ts`
- `src/domain/settlement/settlement.test.ts`
- `tests/integration/startingState.test.ts`
- `tests/fixtures/config.ts`, `tests/fixtures/deepFreeze.ts`

**Змінені:**
- `tsconfig.json` — додано `tests/fixtures`;
- `eslint.config.js` — у тестах дозволено `!` для доступу до відомих елементів фікстур;
- `docs/TECHNICAL_DESIGN.md` 1.3 — уточнення контракту (див. §3);
- `README.md` — статус і структура.

**Видалені:** `tests/integration/toolchain.test.ts` — тимчасовий smoke-тест Етапу 0.

## 3. Архітектура

- **Чисті функції над простими даними (P-03).**
  - Кожна операція повертає новий стан у `Result` і не мутує вхідний. Це перевіряється глибоким заморожуванням вхідних даних у тестах.
  - Атомарність випливає з чистоти: за помилки повертається лише помилка, а старий стан не змінюється.
- **Zod — джерело типів (P-04).**
  - Типи доменної моделі виводяться через `z.infer`.
  - Файли конфігурацій типізуються через `satisfies GameConfigInput`, тому помилки видно ще під час компіляції, а не лише під час валідації.
- **Конфігурації залежать від домену, а не навпаки.** Домен отримує валідовану `GameConfig` параметром і не знає про конкретні дані. Межі шарів перевіряє ESLint.
- **Логіка виробництва описана даними.**
  - Виробництво будівлі задається як `output: { resource, amount, perWorkers }`: ферма — 2 їжі на 1 працівника, шахта — 1 залізо на 2 працівників.
  - Дохід ратуші — `goldIncome`, житло — `housing`, склад — `storageBonus`, виготовлення — `crafting.fixedWorkers`.
  - Зміна балансу не потребує зміни алгоритмів (`TECHNICAL_DESIGN.md` §13).
- **Уточнення контракту** (`TECHNICAL_DESIGN.md` 1.3):
  - спорядження ідентифікується за ID з конфігурації: `Settlement.equipment: Record<Id, number>`, `EquipmentOrder.equipmentId` замість union-типу `EquipmentType`;
  - доменні помилки містять код і деталі без тексту, а текст для гравця формується через словник рядків.
- **Межа з Етапом 2.** Призначення й звільнення працівників реалізовано на рівні домену, бо цього вимагає критерій Етапу 1. Етап 2 додасть команди Application Layer, виробництво, споживання та дохід.

## 4. Тести

| Перевірка | Результат |
|---|---|
| `npm run lint` | ✅ 0 помилок |
| `npm run typecheck` | ✅ 0 помилок |
| `npm run test` | ✅ 74/74 тести, 6 файлів |
| `vite build` | ✅ |
| `npm run test:e2e` | ✅ 1/1 |

**Критерії приймання Етапу 1:**

| Критерій | Де перевірено |
|---|---|
| Ресурси не можуть стати від'ємними | `resources.test.ts` (списання до нуля й нижче, схема запасу); `settlement.test.ts` (інваріант) |
| Витрати виконуються атомарно | `resources.test.ts` («атомарна: за нестачі одного ресурсу нічого не списується») |
| Працівники не призначаються понад доступну чисельність | `population.test.ts`, `settlement.test.ts` (вільні мешканці й місткість будівлі) |
| Слот не може містити дві споруди | `settlement.test.ts` (`SLOT_OCCUPIED`, інваріант «building occupies exactly its own slot») |
| Конфігурації перевіряються | `gameConfig.test.ts` (структура, посилання, правила), `startingState.test.ts` |
| ID сутностей унікальні | `gameConfig.test.ts` (`CONFIG_DUPLICATE_ID`), інваріанти поселення |
| JSON round-trip стартового стану | `startingState.test.ts` |
| Усі доменні тести проходять | ✅ |

## 5. Проблеми та примітки

- **Роботу виконав Claude Code, а не Codex.** Рев'ю за процесом P-05 мав би робити інший агент. Для незалежної перевірки варто запустити `/code-review` або доручити рев'ю Codex.
- **Глобальний стан і генерація ID.** Наразі є лише стан поселення. `GlobalGameState`, а разом із ним і лічильник ID для нових споруд з'являться на Етапі 3 (будівництво) та Етапі 4 (світ і герой). Стартові ID детерміновані (`slot-N`, `building-N`).
- **Тести домену використовують `tests/fixtures/config.ts`, який завантажує конфігурацію через Infrastructure.** Це залежність лише тестів; продакшн-код домену Infrastructure не імпортує.
- **Робоча копія містить вашу незакомічену зміну:** перейменування концепт-арту на `main-menu.jpg`. Вона свідомо не включена в коміт етапу.

## 6. Відповідність документації

- **`GAME_BALANCE.md` 1.2:** числа в конфігураціях збігаються з таблицями §2–§8 і стартовим станом §3.1. Перевірено тестами для ключових значень і валідацією правил.
- **`TECHNICAL_DESIGN.md`:** шари, Zod-схеми, контракт даних §6 (з уточненням 1.3), інваріанти §9, валідація конфігурацій §13.
- **`SCENARIO_01.md`:** ID, назва й позиція стартової фортеці.
- **Відхилення:** немає. Логіки ходу, виробництва й UI не додано — це наступні етапи.

## 7. Наступний етап

**Етап 2 — Економіка та населення** (гілка `stage-02-economy`):
1. Виробництво будівель з `output` з урахуванням місткості складу (`addResources`).
2. Дохід ратуші й грошове утримання (I-17).
3. Споживання їжі та дефіцит (ферми без штрафу).
4. Приріст населення в межах житла.
5. Журнал змін ресурсів з причинами.
6. Команди Application Layer `AssignWorkerCommand` і `UnassignWorkerCommand` поверх операцій домену.
