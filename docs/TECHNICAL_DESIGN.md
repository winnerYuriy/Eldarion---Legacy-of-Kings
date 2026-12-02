# TECHNICAL_DESIGN.md
# ЕЛЬДАРІОН: СПАДОК КОРОЛІВ

**Версія документа:** 1.7
**Призначення:** технічна архітектура, модулі, структура даних і правила взаємодії систем.

Посилання виду `[B-09]` вказують на рішення в `OPEN_QUESTIONS.md`.

## 1. Основні архітектурні принципи

1. Глобальна карта — покрокова (turn-based).
2. Тактичні битви — покрокові (turn-based).
3. Будівництво замку — через фіксовані слоти (fixed slots).
4. Гра розробляється як однокористувацька браузерна стратегія.
5. Доменна логіка не залежить від інтерфейсу.
6. Усі зміни ігрового стану виконуються через команди та сценарії Application Layer.
7. Усі балансні параметри зберігаються в конфігураціях, а не розкидані по коду.
8. MVP не повинен містити складних систем, які не потрібні для першого ігрового циклу.
9. Ігровий стан — це чисті серіалізовані дані, а команди — чисті функції над ним `[P-03]`.

## 2. Технологічний стек

| Компонент | Технологія | Призначення |
|---|---|---|
| Мова | TypeScript | Основна мова |
| Збірка | Vite | Dev server та production build |
| Інтерфейс | React | Меню, панелі, HUD |
| Ігрова сцена | HTML Canvas 2D | Глобальна та бойова карти |
| UI state | Zustand | Стан інтерфейсу |
| Валідація | Zod | Конфігурації та збереження |
| Збереження | IndexedDB | Локальні ігрові збереження |
| Unit-тести | Vitest | Тестування доменної логіки |
| E2E-тести | Playwright | Перевірка користувацьких сценаріїв |
| Аудіо | Web Audio API | Музика та звукові ефекти |

Не додавати залежності без обґрунтування. Не використовувати платні API як обов'язкову залежність основного ігрового циклу.

## 3. Архітектура

Використовувати модульний моноліт із чітким розділенням на чотири шари.

### 3.1. Domain

Містить:
- сутності;
- типи та value objects;
- бізнес-правила;
- доменні сервіси;
- інваріанти;
- розрахунки економіки й бою.

Domain не повинен імпортувати React, Zustand, Canvas, IndexedDB або DOM API.

### 3.2. Application

Містить:
- команди;
- запити;
- use cases;
- координацію доменних модулів;
- послідовність глобального ходу;
- сценарії збереження та завантаження.

Application не повинна містити логіку відображення.

### 3.3. Infrastructure

Містить:
- IndexedDB;
- серіалізацію;
- міграції збережень;
- завантаження конфігурацій;
- адаптери для зовнішніх залежностей.

### 3.4. Presentation

Містить:
- React UI;
- Canvas renderer;
- обробку клавіатури й миші;
- меню;
- панелі;
- HUD;
- екрани карти, замку та битви.

Напрям залежностей:

`Presentation → Application → Domain`

Infrastructure реалізує порти, визначені внутрішніми шарами.

### 3.5. Модель стану `[P-03]`

- `GlobalGameState` складається лише з простих даних: об'єктів, масивів, рядків, чисел і булевих значень. Класів з методами, `Map`, `Set`, `Date`, функцій і циклічних посилань у ньому немає.
- Команда — чиста функція: `(state, command, config) → Result<newState, DomainError[]>`. Вхідний стан не мутується.
- Єдине джерело істини про ігровий стан — сховище Application Layer. Zustand зберігає лише UI-стан: вибрану клітину, відкриті панелі, налаштування відображення.
- Починаючи з Етапу 1, тест «JSON round-trip» перевіряє, що `JSON.parse(JSON.stringify(state))` дає рівний стан.

## 4. Рекомендована структура проєкту

```text
eldarion/
├── docs/
│   ├── GAME_DESIGN_DOCUMENT.md
│   ├── TECHNICAL_DESIGN.md
│   ├── GAME_BALANCE.md
│   ├── MVP_ROADMAP.md
│   ├── OPEN_QUESTIONS.md
│   ├── SCENARIO_01.md
│   └── reports/
├── public/
│   └── assets/
│       ├── images/
│       ├── audio/
│       └── fonts/
├── src/
│   ├── app/
│   ├── domain/
│   │   ├── shared/
│   │   ├── world/
│   │   ├── campaign/
│   │   ├── player/
│   │   ├── hero/
│   │   ├── settlement/
│   │   ├── economy/
│   │   ├── construction/
│   │   ├── population/
│   │   ├── army/
│   │   └── battle/
│   ├── application/
│   │   ├── ports/
│   │   ├── commands/
│   │   ├── queries/
│   │   ├── services/
│   │   └── turn/
│   ├── infrastructure/
│   │   ├── persistence/
│   │   ├── serialization/
│   │   └── config/
│   ├── presentation/
│   │   ├── ui/
│   │   ├── canvas/
│   │   ├── input/
│   │   ├── state/
│   │   └── screens/
│   └── config/
│       ├── balance/
│       └── content/
│           └── strings.uk.ts
├── tests/
│   ├── fixtures/
│   ├── integration/
│   └── e2e/
├── package.json
├── tsconfig.json
└── vite.config.ts
```

Не створювати порожні модулі заради майбутніх функцій. Додавати їх у міру реалізації відповідного етапу.

## 5. Межі доменних модулів

### World
Відповідає за:
- глобальну сітку;
- координати;
- типи клітин і дороги;
- прохідність і вартість руху;
- об'єкти карти;
- позиції армій і поселень.

Сітка квадратна, 8 сусідів. Діагональний крок коштує як прямий, відстань — Чебишева `[B-11]`. Модуль не відповідає за відображення карти.

### Turn
Відповідає за:
- номер ходу;
- активного гравця;
- фази ходу;
- завершення ходу;
- послідовність оновлення систем.

### Settlement
Відповідає за:
- поселення;
- власника;
- рівень розвитку;
- населення;
- ресурси;
- будівельні слоти;
- споруди;
- склад спорядження;
- гарнізон.

### Economy
Відповідає за:
- ресурси;
- доходи (ратуша, захоплені об'єкти);
- витрати й утримання;
- виробництво;
- споживання;
- місткість складу;
- обмін на ринку.

### Population
Відповідає за:
- чисельність цивільного населення;
- резерв вільних мешканців;
- призначення та звільнення працівників;
- приріст населення й місткість житла;
- списання мешканців під час найму `[B-08]`.

### Construction
Відповідає за:
- визначення доступних споруд;
- перевірку вимог;
- доступність і відкриття слотів;
- вартість;
- будівельну чергу;
- час будівництва;
- завершення будівництва;
- демонтаж;
- підвищення рівня поселення.

Один слот може містити не більше однієї споруди.

### Army
Відповідає за:
- типи військ;
- чисельність загонів;
- виробництво спорядження;
- найм і поповнення;
- мораль;
- утримання армії.

### Battle
Відповідає за:
- бойову карту;
- сторони битви;
- раунди та почергову активацію загонів `[B-09]`;
- рух;
- атаки й відповіді;
- розрахунок шкоди;
- мораль;
- умови перемоги, поразки й нічиєї.

Результат битви передається кампанії через Application Layer.

### Hero
Відповідає за:
- навички героя;
- армію героя;
- стан відновлення після знищення армії;
- доступні дії.

Досвід і рівні героя в MVP не реалізуються `[I-02]`.

### Campaign
Відповідає за:
- сюжетні завдання;
- сценарні тригери;
- події;
- умови завершення кампанії.

## 6. Основні структури даних

Наведені типи є початковим контрактом. Реалізація може уточнювати їх, але не повинна порушувати затверджені правила гри. Остаточні типи виводяться із Zod-схем (§13).

```ts
type Id = string;

type ResourceType =
  | "gold"
  | "wood"
  | "stone"
  | "iron"
  | "food";

// Спорядження ідентифікується за EquipmentDefinition.id з конфігурації
// ("spear", "bow", "sword", "shield", "crossbow", "light_armor"), а не
// жорстким union-типом: новий рецепт не потребує зміни коду (§13).

type ResourceBundle =
  Partial<Record<ResourceType, number>>;

interface GridPosition {
  x: number;
  y: number;
}

interface Population {
  civilians: number;               // цивільне населення
  unemployed: number;              // вільні мешканці
  assigned: Record<Id, number>;    // BuildingInstance.id → кількість працівників
}

interface BuildingSlot {
  id: Id;
  index: number;
  unlocked: boolean;
  buildingId: Id | null;           // BuildingInstance.id
}

interface BuildingInstance {
  id: Id;
  definitionId: Id;
  slotId: Id;
  status: "constructing" | "active";
  turnsRemaining: number;
}

type ConstructionTask =
  | { kind: "build"; buildingId: Id; turnsRemaining: number }
  | { kind: "unlockSlot"; slotId: Id; turnsRemaining: number }
  | { kind: "upgradeTier"; targetTier: 2 | 3 | 4; turnsRemaining: number };

interface EquipmentOrder {
  id: Id;
  buildingId: Id;                  // казарма або кузня
  equipmentId: Id;                 // EquipmentDefinition.id
  quantity: number;
  turnsRemaining: number;
}

interface RecruitmentOrder {
  id: Id;
  unitTypeId: Id;
  count: number;
  turnsRemaining: number;
}

interface Settlement {
  id: Id;
  ownerId: Id;
  name: string;
  position: GridPosition;
  tier: 1 | 2 | 3 | 4;
  population: Population;
  resources: Record<ResourceType, number>;
  equipment: Record<Id, number>;   // EquipmentDefinition.id → кількість
  slots: BuildingSlot[];
  buildings: BuildingInstance[];
  slotUnlocksThisTier: number;
  constructionQueue: ConstructionTask[];   // максимум 3
  equipmentQueue: EquipmentOrder[];
  recruitmentQueue: RecruitmentOrder[];
  marketTradedThisTurn: ResourceBundle;
  garrisonArmyId: Id | null;
}

interface UnitStack {
  id: Id;
  unitTypeId: Id;
  count: number;
  morale: number;
}

interface Army {
  id: Id;
  ownerId: Id;
  position: GridPosition;
  heroId: Id | null;
  unitStacks: UnitStack[];
  movementRemaining: number;
}

type HeroSkill = "tactics" | "logistics" | "management";

interface Hero {
  id: Id;
  ownerId: Id;
  name: string;
  skills: HeroSkill[];
  armyId: Id | null;
  position: GridPosition;
  recoveryTurnsRemaining: number;  // > 0 — герой не може рухатися
}

type TerrainType =
  | "plain"
  | "forest"
  | "hill"
  | "swamp"
  | "mountain"
  | "water"
  | "ford"
  | "bridge";

interface WorldTile {
  terrain: TerrainType;
  road: boolean;
}

interface WorldObject {
  id: Id;
  kind: "resourceSite" | "banditCamp" | "settlement";
  definitionId: Id;
  position: GridPosition;
  ownerId: Id | null;
  guardArmyId: Id | null;
}

interface WorldState {
  width: number;                   // 24
  height: number;                  // 18
  tiles: WorldTile[];              // row-major: index = y * width + x
  objects: WorldObject[];
}

interface CampaignState {
  scenarioId: Id;
  objectives: { id: Id; status: "active" | "completed" | "failed" }[];
  flags: Record<string, boolean>;
  firedEventIds: Id[];
  result: "inProgress" | "victory" | "defeat";
}

interface RngState {
  seed: number;
  state: number;
}

interface GlobalGameState {
  schemaVersion: number;
  turn: number;
  activePlayerId: Id;
  phase:
    | "player"
    | "ai"
    | "production"
    | "upkeep"
    | "events";
  rng: RngState;
  world: WorldState;
  campaign: CampaignState;
  heroes: Hero[];
  settlements: Settlement[];
  armies: Army[];
  activeBattle: BattleState | null;
}
```

**Правила моделі:**
- Ресурси зберігаються в `Settlement`. Дохід захоплених об'єктів зараховується в головне поселення власника `[I-03]`.
- Слоти універсальні. Поля рівня будівлі, статусу `damaged`, `supply` та `experience` вилучені з контракту MVP `[I-04]`.
- `currentHp` загону існує лише в `BattleStack` під час битви. Після битви кількість бійців записується назад у `UnitStack.count`.
- Не зберігати в доменній моделі CSS-класи, координати пікселів, відкритість модальних вікон або інші UI-значення.

## 7. Команди Application Layer

Мінімальний перелік команд MVP:

- **Глобальна карта:** `MoveArmyCommand`, `EndPlayerTurnCommand`, `CaptureWorldObjectCommand`.
- **Поселення:**
  - `AssignWorkerCommand`, `UnassignWorkerCommand`;
  - `StartConstructionCommand`, `UnlockSlotCommand`, `DemolishBuildingCommand`, `UpgradeSettlementCommand`;
  - `QueueEquipmentCommand`, `QueueRecruitmentCommand`;
  - `TradeResourceCommand`.
- **Битва:** `StartBattleCommand`, `MoveBattleUnitCommand`, `AttackBattleUnitCommand`, `DefendBattleUnitCommand`, `EndBattleUnitActivationCommand`.
- **Збереження:** `SaveGameCommand`.

`EndBattleTurnCommand` вилучено: за почергової активації сторона передає хід після кожної активації `[B-09]`.

Запити:
- `GetGameStateQuery`
- `GetSettlementQuery`
- `GetArmyQuery`
- `GetAvailableBuildingsQuery`
- `GetAvailableRecruitmentQuery`
- `GetMarketPricesQuery`
- `LoadGameQuery`

Кожна команда повинна:
1. Перевірити вхідні дані.
2. Перевірити доменні передумови.
3. Застосувати зміну атомарно.
4. Повернути типізований результат або доменні помилки.
5. Не залежати від UI.

## 8. Послідовність глобального ходу

Порядок фаз:

1. Гравець виконує доступні дії.
2. Гравець натискає «Завершити хід».
3. Система перевіряє можливість завершення ходу.
4. Виконуються дії AI та нейтральних сторін.
5. Виконується виробництво поселень і нараховується дохід ратуші та захоплених об'єктів (у межах місткості складу).
6. Списується їжа населення й армій; визначається дефіцит.
7. Списується грошове утримання армії.
8. Оновлюється будівельна черга.
9. Оновлюються черги спорядження.
10. Оновлюються черги найму.
11. Застосовується приріст населення.
12. Оновлюються тимчасові ефекти (мораль від дефіциту, відновлення героя).
13. Перевіряються події й сюжетні умови.
14. Збільшується номер ходу.
15. Відновлюється запас руху армій гравця, і гравець активується.

Повторний виклик фази не повинен повторно нараховувати ресурси або списувати утримання.

## 9. Економічні інваріанти

- Ресурси є цілими невід'ємними числами.
- Не допускаються NaN та Infinity.
- Перед витратою перевіряється повна вартість.
- Якщо ресурсів недостатньо, нічого не списується.
- Виробництво обмежується місткістю складу.
- Кожна зміна запасу має причину.
- UI не виконує економічних розрахунків.
- Всі розрахунки виконуються в доменному шарі.
- Округлення виконується однією доменною утилітою за правилами `GAME_BALANCE.md` §1.

## 10. Модель покрокової битви

```ts
interface BattleStack {
  id: Id;
  sourceStackId: Id;               // UnitStack.id
  side: "attacker" | "defender";
  unitTypeId: Id;
  currentHp: number;
  morale: number;
  position: GridPosition;
  activatedThisRound: boolean;
  actionPointsRemaining: number;
  defending: boolean;
}

interface BattleState {
  id: Id;
  round: number;
  activeSide: "attacker" | "defender";
  activeStackId: Id | null;
  status:
    | "setup"
    | "inProgress"
    | "victory"
    | "defeat"
    | "draw";
  map: BattleMap;
  stacks: BattleStack[];
  actionLog: BattleAction[];
}
```

Кількість бійців загону не зберігається, а обчислюється як `ceil(currentHp / unit.hp)`.

```ts
type BattleTerrain =
  | "plain"
  | "forest"
  | "hill"
  | "swamp"
  | "rocky"
  | "fortification"
  | "impassable";

interface BattleMap {
  templateId: Id;                  // "plain" | "forest" | "hills" | "swamp" | "fortress"
  width: number;                   // 12
  height: number;                  // 8
  tiles: BattleTerrain[];          // row-major: index = y * width + x
}
```

Шаблон бойової карти обирається за місцевістю клітини глобальної карти. Розстановка загонів фіксована: нападник — стовпці x 0–1, захисник — x 10–11 (`GAME_BALANCE.md` §9.8) `[I-18]`. Шаблони зберігаються в конфігураціях і валідуються як решта контенту.

**Базові правила:**
- Сторони активують по одному загону по черзі. Якщо в однієї сторони не залишилося неактивованих загонів, інша активує решту підряд `[B-09]`.
- Кожна активація дає 2 ОД.
- Загін не може виконати більше однієї активації за раунд.
- Переміщення перевіряє прохідність і вартість клітин.
- Атака перевіряє дальність, доступність цілі та пряму видимість.
- Шкода, відповідь, фланг і мораль рахуються за `GAME_BALANCE.md` §9 у фіксованому порядку.
- Перемога, поразка й нічия визначаються доменними умовами.

**RNG:** бойова математика MVP детермінована. Seeded RNG зі стану (`GlobalGameState.rng`) використовується для AI та подій, щоб тестові сценарії можна було відтворити.

## 11. UI та Canvas

- Canvas renderer отримує read-only snapshot стану й відображає його.
- React відповідає за меню, панелі, діалоги та HUD.
- Input layer перетворює натискання клавіш і миші на команди.
- Canvas не змінює доменні об'єкти.
- Рендеринг не запускає виробництво, рух або бойові розрахунки.
- Відображення карти не повинно бути джерелом істини про ігровий стан.
- Тексти UI й контенту зберігаються в словнику `src/config/content/strings.uk.ts`, а не в JSX `[P-07]`.

## 12. Збереження гри

Основне сховище MVP — IndexedDB.

Кожне збереження повинно містити:
- `schemaVersion`;
- `gameVersion`;
- дату й час збереження (ISO-рядок);
- seed і стан RNG кампанії;
- серіалізований стан;
- метадані слота.

Вимоги:
- Zod-валідація перед завантаженням;
- версіонування формату;
- можливість міграції старих збережень;
- атомарний запис;
- обробка пошкоджених файлів;
- щонайменше три слоти збереження.

**Зараз (до Етапу 8, `[I-24]`):** автозбереження після кожної успішної дії (команди) і кожного «Завершити хід» у файл `avtosave` у файловій системі браузера (OPFS), щоразу з перезаписом; браузер без OPFS — localStorage (`eldarion.save.auto`). Запис OPFS іде в тимчасову копію й підміняє файл лише після `close()` (атомарно), записи йдуть по черзі; гра не чекає на запис. Формат `SaveRecord` (`application/save/saveGame.ts`): `formatVersion`, `gameVersion`, `savedAt`, `slot`, підсумок для вікна «Продовжити» (сценарій, герой, хід) і `GameState`. Сховище — асинхронний порт `SaveStore`, реалізація `infrastructure/save/browserSaveStore.ts`; корінь застосунку передає його в Presentation, сесія викликає автозбереження після кожної вдалої команди й ходу (`GameSessionOptions.autosave`). Про вдале збереження UI не повідомляє, лише про збій (`GameSessionSnapshot.autosaveFailed`). Етап 8 додає ручні слоти.

Не серіалізувати функції, DOM, Canvas-контексти або Zustand store. Оскільки стан складається з простих даних (§3.5), серіалізація зводиться до JSON і валідації.

## 13. Конфігурації

Ресурси, будівлі, юніти, рецепти, ринкові ціни, об'єкти світу й бойові модифікатори зберігаються в окремих типізованих конфігураціях.

Кожен запис має стабільний ID. Перед запуском гри перевіряти:
- правильність структури;
- унікальність ID;
- коректність посилань;
- невід'ємність вартостей;
- допустимість характеристик.

Zod-схеми є джерелом істини для типів конфігурацій і збережень: TypeScript-типи виводяться через `z.infer`, а не дублюються вручну `[P-04]`.

Зміна балансу не повинна вимагати зміни алгоритмів.

## 14. Тестування

**Unit-тести:**
- транзакції ресурсів;
- виробництво;
- дохід і утримання;
- призначення працівників;
- приріст населення;
- слоти будівництва, відкриття слотів, демонтаж;
- завершення споруд;
- споживання їжі;
- рух;
- шкода, відповідь, фланг;
- мораль;
- черговість ходів і активацій;
- умови перемоги;
- округлення;
- JSON round-trip стану.

**Integration-тести:**
- завершення глобального ходу;
- виробничий цикл;
- найм;
- захоплення об'єкта;
- завершення битви;
- збереження та завантаження;
- проходження ключових кроків `SCENARIO_01.md`.

**E2E-тести:**
- нова кампанія;
- призначення працівників;
- будівництво;
- рух героя;
- початок і завершення битви;
- збереження та відновлення гри.

## 15. Нефункціональні вимоги

- TypeScript strict.
- Не використовувати `any` без обґрунтування.
- Детермінована логіка за однакового стану та seed.
- Валідація збережень і конфігурацій.
- Відсутність обов'язкових платних API.
- Логування критичних помилок і фаз ходу.
- Оптимізація після профілювання, а не перед ним.

## 16. Правила для AI-агентів

1. Перед роботою прочитати всі документи в `docs/`.
2. Не змінювати режими turn/turn/slots.
3. Не переносити доменні правила в React або Canvas.
4. Не реалізовувати функції поза поточним етапом MVP.
5. Перед великим рефакторингом описати план і перелік файлів.
6. Після змін запускати lint, typecheck, tests і build.
7. Не приховувати невдалі тести.
8. У звіті перелічувати зміни, перевірки, обмеження та наступний крок.
9. Якщо документи суперечать один одному — зупинитися, описати конфлікт і додати його в `OPEN_QUESTIONS.md`.
10. Не реалізовувати функціональність, що залежить від питання зі статусом ⏳ в `OPEN_QUESTIONS.md`; у звіті посилатися на ID питання.

## 17. Журнал змін

### 1.7 — 2026-12-02 (карта 48 × 36)

- Карта сценарію 48 × 36 генерується детермінованим скриптом `tools/generate-scenario01-map.mjs` (річка 4-зв'язна, щоб її не можна було перетнути діагоналлю).
- Рендер карти розділено: `canvas/terrainPainter.ts` один раз малює землю (шумове змішування кольорів, береги, тіні висоти, звивисті дороги, мости, броди, декор зі спрайтів) в offscreen-полотно; `canvas/worldRenderer.ts` щокадру накладає досяжну область, шлях, поселення, об'єкти й армії з урахуванням камери.
- Камера: перетягування, колесо, стрілки, «До героя» (H); центрування на героя при першому показі й зміні розміру, доки гравець сам не зсунув огляд. Мінімапа (`map/Minimap.tsx`) переводить огляд кліком.
- `ReachableCellView.from` — попередня клітина шляху для показу маршруту.
- Багатоходові маршрути (I-23, перегляд): домен `createRoutePlanner` (`world/movement.ts`) рахує найдешевші шляхи без межі руху й ділить маршрут на ходи; запит `createHeroRoutePlanner` віддає його Presentation. Частина маршруту на поточний хід виконується звичайною командою `MoveArmy`. За однакової вартості Дейкстра обирає шлях дорогою й без зайвих діагоналей (`detour`).
- Туман війни (I-24): `GameState.explored` — рядок «0»/«1» по клітинах для гравця `activePlayerId`; `world/fog.ts` (розвідка колом, перевірка). Нерозвідані клітини блокують рух і маршрути гравця; `getWorldView` ховає чуже під туманом. Мальований туман — `canvas/fog.ts` (розмита маска з шумовим краєм, хмари; перемальовується лише при зміні розвіданого).
- Автозбереження (I-24) — див. §12.
- Рух героя як у «Богатирях»: перший клік — маршрут (`drawRoute`: зелене/червоне, стрілки, номери ходів), другий — покрокова анімація вершника (`canvas/rider.ts`, 150 мс на клітину, камера стежить), після неї — команда руху. Кадри малюються в циклі `requestAnimationFrame`; з `prefers-reduced-motion` анімації немає. «Завершити хід» вимкнено, доки герой у дорозі.

### 1.6 — 2026-12-01 (Етап 4)

- `GameState` доповнено `world` (сітка 24 × 18, об'єкти), `heroes` і `armies`; позиція героя — позиція його армії.
- Конфігурація доповнена `world` (вартість руху, база, бонус «Логістики»), `worldObjects` (типи об'єктів і дохід) і `scenario` (карта рядками-символами, об'єкти, охорона, герой, стартова армія) з валідацією розмірів, символів, прохідності й посилань.
- Домен: `world/world.ts` (клітини, сусіди, вартість входу), `world/pathfinding.ts` (Дейкстра), `world/movement.ts` (`moveArmy` із захопленням), `hero/hero.ts` (ім'я героя з валідацією).
- Команда `MoveArmy`; `endPlayerTurn` відновлює рух і знижує мораль за нестачу; економіка враховує армії, «Управління» й дохід об'єктів (`economyContextFor`).
- Запит `getWorldView`; Canvas-рендерер `presentation/canvas/worldRenderer.ts` отримує лише модель і малює її; ввід — у `MapPanel`.
- Екран кампанії з вкладками «Карта» й «Поселення» (`CampaignScreen`).

### 1.5 — 2026-12-01 (Етап 3)

- `GameState.nextId` — лічильник детермінованих ID нових сутностей (`allocateId`); нові споруди мають ID `bld-N`.
- Конфігурація доповнена `construction` (довжина черги, найвищий рівень у MVP, частка повернення) і `market` (ціни, ліміт за хід); будівля ринку має прапорець `market`.
- Команди `StartConstruction`, `UnlockSlot`, `DemolishBuilding`, `UpgradeSettlement`, `TradeResource` (§7).
- `endPlayerTurn` — завершення ходу для поселень: економіка → будівельна черга → скидання лімітів ринку → наступний хід (§8; AI, найм і події — Етапи 4–7).
- Ігрова сесія Application Layer (`application/session/gameSession.ts`): єдине джерело ігрового стану з підпискою; Presentation читає знімки через `useSyncExternalStore` (§3.5).
- Запит `getSettlementView` (`application/queries/settlementView.ts`) готує модель екрана поселення: UI не рахує місткість, вартості й доступність (§9, §11).
- Конфігурацію перевіряє корінь застосунку (`src/app/App.tsx`) і передає через контекст.

### 1.4 — 2026-12-01 (Етап 2)

- `GameState` (`src/domain/game/gameState.ts`) реалізовано поетапно: зараз `schemaVersion`, `turn`, `activePlayerId`, `settlements` і `lastEconomyTurn`. Решта полів §6 додається на Етапах 4–7.
- `lastEconomyTurn` захищає економічну фазу від повторного виконання в тому самому ході (§8).
- Економічна фаза повертає журнал змін ресурсів (`ResourceChange`: ресурс, сума зі знаком, причина, будівля-джерело). Сума журналу дорівнює зміні запасу (§9).
- Загальні економічні параметри винесено в `GameConfig.economy` (§13).
- Команди Application Layer приймають `unknown` і валідують вхід через Zod (`INVALID_COMMAND`).

### 1.3 — 2026-12-01 (Етап 1)

- Спорядження ідентифікується за `EquipmentDefinition.id`: `Settlement.equipment` — `Record<Id, number>`, `EquipmentOrder.equipmentId` замість union-типу `EquipmentType` (§6).
- Доменні помилки містять код і структуровані деталі без тексту; текст для гравця формує Presentation за кодом через словник (§7, §11).

### 1.2 — 2026-12-01

- `[I-18]` Додано тип `BattleMap`, шаблони бойових карт і фіксовану розстановку (§10).

### 1.1 — 2026-12-01

- `[P-03]` Принцип серіалізованого стану й чистих команд (§1, §3.5).
- `[B-11]` Квадратна сітка з 8 сусідами (§5).
- `[I-03]` `[I-04]` Оновлено контракт даних: герой, світ, кампанія, RNG, черги; вилучено зайві поля (§6).
- `[B-08]` Population без пулу рекрутів (§6).
- `[B-09]` Почергова активація, `BattleStack` з пулом HP (§10).
- Додано команди відкриття слотів, демонтажу, підвищення рівня, спорядження, ринку й захисту (§7).
- Оновлено послідовність глобального ходу (§8).
- `[P-04]` Zod як джерело типів (§13).
- `[P-07]` Словник текстів UI (§11).
- Нові правила для агентів щодо `OPEN_QUESTIONS.md` (§16).

### 1.0

Початкова версія.

**Кінець документа TECHNICAL_DESIGN.md, версія 1.7.**
