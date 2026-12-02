# Ельдаріон: Спадок Королів

Однокористувацька покрокова фентезійна стратегія для браузера: відновлення фортеці, економіка поселення з розподілом робітників, будівництво замку у фіксовані слоти, покрокова глобальна карта та покрокові тактичні битви.

> **Статус:** Етапи 0–5 — доменне ядро, економіка, будівництво, глобальна карта 48 × 36 з рухом героя й захопленням об'єктів, військо й найм (Нова гра → Почати кампанію). Казарма й кузня виготовляють спорядження; у казармі наймають бійців з вільних мешканців — вони приходять у гарнізон, звідки герой забирає їх у фортеці. Рух героя: клік — маршрут (зелене — цей хід, червоне — наступні), ще клік — герой рушає. Карту можна тягнути мишею, гортати колесом чи стрілками, клавіша H повертає огляд до героя, мінімапа переносить огляд кліком. Карту вкриває туман війни — герой розвідує землі, коли йде. Після кожної дії та кожного «Завершити хід» гра мовчки перезаписує файл автозбереження `avtosave` у сховищі браузера; «Продовжити» в меню завантажує його. Битв ще немає. План розробки — [`docs/MVP_ROADMAP.md`](docs/MVP_ROADMAP.md).

## Вимоги

- Node.js **20.19+** (перевірено на 26.13)
- npm 11+
- Git

## Швидкий старт

```bash
npm install
npm run dev
```

Dev-сервер відкривається на `http://localhost:5173`.

## Команди

| Команда | Що робить |
|---|---|
| `npm run dev` | Dev-сервер Vite з гарячим перезавантаженням |
| `npm run build` | Перевірка типів і production-збірка в `dist/` |
| `npm run preview` | Локальний перегляд production-збірки |
| `npm run typecheck` | Перевірка TypeScript (застосунок і конфігурації) |
| `npm run lint` | ESLint, зокрема перевірка меж між шарами архітектури |
| `npm run test` | Unit- та integration-тести (Vitest) |
| `npm run test:watch` | Vitest у режимі спостереження |
| `npm run test:e2e` | E2E-тести (Playwright, сам збирає й запускає preview) |
| `npm run check` | lint + typecheck + test + build — повна перевірка перед комітом |

Перед першим запуском E2E на новій машині встановіть браузер:

```bash
npx playwright install chromium
```

## Публікація на GitHub Pages

Після кожного push у `main` GitHub Actions перевіряє проєкт (`npm run check`) і, якщо все зелене, публікує збірку на GitHub Pages (`.github/workflows/deploy-pages.yml`). Збірка використовує відносні шляхи, тож працює з будь-якої адреси.

**Одноразове налаштування:**

1. Створіть репозиторій на [github.com/new](https://github.com/new) без README, `.gitignore` і ліцензії. На безкоштовному плані GitHub Pages працює лише для **публічних** репозиторіїв: увесь код, документація й зображення будуть відкриті.
2. У репозиторії відкрийте **Settings → Pages** і в полі **Source** оберіть **GitHub Actions**.
3. Підключіть репозиторій і надішліть код (Git попросить увійти в GitHub через браузер):
   ```bash
   git remote add origin https://github.com/<користувач>/<репозиторій>.git
   git push -u origin main
   ```
4. На вкладці **Actions** дочекайтеся зеленої галочки. Гра буде за адресою `https://<користувач>.github.io/<репозиторій>/`.

Далі кожен `git push` у `main` оновлює гру автоматично.

## Налагодження

- `http://localhost:5173/?hotspots` — показує клікабельні зони головного меню (бірюзові рамки). Координати зон задаються в пікселях зображення в `src/presentation/screens/mainMenuLayout.ts`.
- Налаштування гравця зберігаються в `localStorage` під ключем `eldarion.settings`.

## Структура

```text
docs/                 документація гри (GDD, технічний дизайн, баланс, роадмап, сценарій)
docs/reports/         звіти про завершення етапів
src/app/              точка входу та корінь застосунку
src/domain/           доменна логіка: правила, інваріанти, Zod-схеми (тести поруч, *.test.ts)
src/infrastructure/   завантаження конфігурацій (далі — збереження)
src/config/balance/   балансні дані з GAME_BALANCE.md
src/config/content/   словник текстів UI (strings.uk.ts)
tests/fixtures/       спільні тестові дані та хелпери
tests/integration/    integration-тести (Vitest)
tests/e2e/            E2E-тести (Playwright)
```

Модулі `src/domain`, `src/application`, `src/infrastructure` і `src/presentation` додаються в міру реалізації етапів (`docs/TECHNICAL_DESIGN.md` §4). Порожні модулі «на майбутнє» не створюються.

## Архітектурні правила, які перевіряє lint

- `src/domain/**` не імпортує React, Zustand, а також Application, Infrastructure, Presentation чи App.
- `src/domain/**` не використовує DOM-глобали (`window`, `document`, `indexedDB` тощо), `Math.random` і `Date.now`: логіка має бути детермінованою, випадковість береться із seeded RNG у стані.
- `src/application/**` не імпортує React, Zustand, Infrastructure, Presentation чи App.
- `any` заборонений (`@typescript-eslint/no-explicit-any`).

Повний опис архітектури — [`docs/TECHNICAL_DESIGN.md`](docs/TECHNICAL_DESIGN.md).

## Процес розробки

- Кожен етап роадмапу виконується в окремій гілці (`stage-XX-назва`).
- Етап завершується комітом і звітом `docs/reports/STAGE_XX.md` (формат — `docs/MVP_ROADMAP.md` §9).
- Перед злиттям в `main` має проходити `npm run check` і `npm run test:e2e`.
- Відкриті питання та рішення щодо дизайну — [`docs/OPEN_QUESTIONS.md`](docs/OPEN_QUESTIONS.md).
