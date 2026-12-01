# Звіт: Етап 0 — Аудит і підготовка проєкту

**Дата:** 2026-12-01
**Виконавець:** Claude Code
**Гілка:** `stage-00-setup`
**Статус:** усі критерії приймання виконано; гілка очікує злиття в `main`.

## 1. Результат

**Аудит вихідного стану:**
- у каталозі були лише `docs/` (6 документів) і два концепт-арти; git-репозиторію не було;
- Node.js 26.13.1, npm 11.20.0, Git 2.56.1 — доступні;
- `OPEN_QUESTIONS.md` не містить питань ⏳, отже Етап 1 нічого не блокує.

**Що зроблено:**
- ініціалізовано git-репозиторій (`main`), додано `.gitignore` і `.gitattributes` (LF для текстових файлів);
- перший коміт у `main` містить документацію та концепт-арти;
- створено каркас Vite + React + TypeScript з тимчасовим стартовим екраном;
- налаштовано TypeScript strict, ESLint з правилами меж між шарами, Vitest і Playwright;
- додано словник текстів UI (`strings.uk.ts`, P-07);
- написано `README.md` з інструкціями запуску;
- додано `.claude/launch.json` для запуску dev-сервера з Claude Code.

## 2. Змінені файли

**Коміт `main`:**
- `.gitignore`, `.gitattributes`
- `docs/*.md` (6 документів)
- 2 концепт-арти `*.jpg` у корені

**Гілка `stage-00-setup`:**
- `package.json`, `package-lock.json`
- `tsconfig.json`, `tsconfig.node.json`
- `vite.config.ts`, `playwright.config.ts`, `eslint.config.js`
- `index.html`
- `src/app/main.tsx`, `src/app/App.tsx`, `src/app/styles.css`
- `src/config/content/strings.uk.ts`
- `tests/integration/toolchain.test.ts`
- `tests/e2e/smoke.spec.ts`
- `README.md`
- `.claude/launch.json`
- `docs/reports/STAGE_00.md`

## 3. Архітектура

**Версії залежностей:**

| Залежність | Версія | Призначення |
|---|---|---|
| react, react-dom | 19.3 | UI |
| zod | 4.6 | валідація конфігурацій і збережень (з Етапу 1) |
| zustand | 5.1 | UI-стан (з Етапу 3А) |
| typescript | 6.0 | мова |
| vite, @vitejs/plugin-react | 8.4, 6.3 | збірка |
| vitest | 5.1 | unit/integration |
| @playwright/test | 1.65 | E2E |
| eslint, typescript-eslint | 10.16, 8.74 | lint |

**Прийняті рішення:**
- Точка входу — `src/app/main.tsx`, а не `src/main.tsx` за замовчуванням Vite. Так структура відповідає `TECHNICAL_DESIGN.md` §4, де `src/app/` — корінь застосунку.
- Створено лише каталоги, які вже мають файли: `src/app`, `src/config/content`, `tests/integration`, `tests/e2e`, `docs/reports`. Шари `domain`, `application`, `infrastructure` і `presentation` з'являться на відповідних етапах (`TECHNICAL_DESIGN.md` §4: «не створювати порожні модулі»).
- Два tsconfig: `tsconfig.json` (браузерний код і integration-тести, типи `vite/client`) та `tsconfig.node.json` (конфіги й E2E, типи `node`). Додатково до `strict` увімкнено `noUncheckedIndexedAccess`, `noImplicitReturns`, `verbatimModuleSyntax` і `erasableSyntaxOnly`.
- **ESLint перевіряє архітектуру автоматично:**
  - Domain не імпортує React, Zustand чи зовнішні шари;
  - Domain не використовує DOM-глобали, `Math.random` і `Date.now`;
  - Application не імпортує React, Zustand, Infrastructure чи Presentation;
  - `any` заборонений.
  
  Правила перевірено на тимчасових файлах-порушниках: усі 7 порушень виявлено, файли видалено.
- E2E запускаються на production-збірці (`vite build` + `vite preview` на порту 4173), щоб перевіряти те, що отримає гравець.
- `npm run build` спершу виконує typecheck, `npm run check` — повна перевірка перед комітом.

## 4. Тести

| Перевірка | Команда | Результат |
|---|---|---|
| Lint | `npm run lint` | ✅ 0 помилок |
| Typecheck | `npm run typecheck` | ✅ 0 помилок |
| Unit/integration | `npm run test` | ✅ 2/2 тести |
| Production build | `vite build` | ✅ `dist/` (JS 219.6 kB, gzip 68.9 kB) |
| E2E | `npm run test:e2e` | ✅ 1/1 тест (Chromium) |
| Dev-сервер | `npm run dev` | ✅ сторінка й модулі віддаються (HTTP 200) |
| Правила меж шарів | ESLint на тимчасових файлах | ✅ 7/7 порушень виявлено |

## 5. Проблеми та примітки

- `tests/integration/toolchain.test.ts` — тимчасовий smoke-тест. Його слід видалити на Етапі 1, коли з'являться доменні тести.
- Браузер Playwright (Chromium headless shell 1255) уже був встановлений на цій машині. На іншій машині потрібно виконати `npx playwright install chromium`.
- Концепт-арти лежать у корені з довгими автоматичними назвами. Їх варто перенести, наприклад, у `docs/concept-art/`, коли створюватиметься `ART_DIRECTION.md` (P-08).
- Віддалений репозиторій (GitHub тощо) не налаштований.
- npm пропонує оновлення до 12.x — не виконувалось, на роботу не впливає.

## 6. Відповідність документації

- **Критерії приймання Етапу 0** (`MVP_ROADMAP.md` §4): усі виконано — git-репозиторій із першим комітом, локальний запуск, production build, typecheck, lint, тестове середовище, структура за `TECHNICAL_DESIGN.md` §4.
- **Стек** відповідає `TECHNICAL_DESIGN.md` §2. Нових залежностей поза стеком не додано. Web Audio API — вбудований у браузер, пакет не потрібен.
- **Відхилення:** немає. Ігрових механік не реалізовано, як і вимагає заборона Етапу 0.

## 7. Наступний етап

**Етап 1 — Доменне ядро** (виконавець за роадмапом — Codex, перевірка — Claude Code). Гілка `stage-01-domain-core` від `main` після злиття цієї гілки.

Рекомендований порядок:
1. Утиліта округлення та тип `Result` / доменні помилки.
2. Zod-схеми конфігурацій (ресурси, будівлі, спорядження, юніти) з типами через `z.infer`.
3. Конфігурації за `GAME_BALANCE.md` §2–§8 і валідація ID та посилань.
4. `ResourceBundle` з атомарними транзакціями, `Population`, `BuildingSlot`, `Settlement`.
5. Фабрика стартового стану за `GAME_BALANCE.md` §3.1 і тест JSON round-trip.
