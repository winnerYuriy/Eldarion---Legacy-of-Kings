# ART_PROMPTS.md
# ЕЛЬДАРІОН: СПАДОК КОРОЛІВ — промпти для Leonardo.ai

**Версія:** 1.2 · 2026-12-11
**Призначення:** промпти для зображень воїнів героя й розбійників, у стилі вже наявних спрайтів `incoming-art/units/shieldbearer.png` і `archer.png` (§1–§5), і для ігрового світу в затишному яскравому стилі (§6).

## 1. Як генерувати

**Налаштування Leonardo.ai:**
- **Модель:** Leonardo Phoenix або Lucid Origin (добре тримають промпт і деталі).
- **Стиль (Style):** Illustration або Concept Art; Contrast — Medium.
- **Формат:** 2:3, портретний (наприклад, 832 × 1248).
- **Прозорість:** якщо в модели є перемикач **Transparency** — увімкнути. Якщо немає — генерувати на рівному світлому тлі (у промпті вже є `plain light background`), фон приберемо потім.
- **Єдиний стиль:** в **Image Guidance → Style Reference** завантажити `shieldbearer.png` (сила — Mid). Тоді всі воїни будуть в одній манері.
- **Кількість:** 4 варіанти за раз; беремо той, де фігура видна повністю, від шолома до чобіт, і зброя не обрізана.

**Як складати промпт:** спільний блок стилю (§2) + опис юніта (§3 або §4). Негативний промпт (§2) — у поле **Negative Prompt**.

**Куди класти результат:** `incoming-art/units/<файл>.png`. Назви файлів — у таблицях нижче, вони збігаються з ID юнітів у грі.

## 2. Спільні блоки

**Стиль (додавати в кінець кожного промпту):**

```
full body, standing three-quarter view facing right, single character, painterly semi-realistic fantasy game unit art, medieval Eastern European setting, hand-painted digital illustration, soft studio lighting, crisp clean silhouette, muted earthy colors, high detail, centered, isolated on plain light background, no ground, no shadow
```

**Негативний промпт:**

```
cropped, cut off feet, cut off weapon, multiple characters, crowd, background scenery, landscape, ground, cast shadow, drop shadow, text, lettering, letters on clothing, watermark, logo, signature, artist signature, spiked pauldrons, frame, border, blurry, lowres, extra limbs, extra fingers, deformed hands, distorted face, anime, chibi, cartoon, 3d render, plastic, photo, modern clothing, fantasy plate armor with spikes, glowing effects
```

## 3. Воїни героя (Ешфорд)

**Геральдика:** синя туніка або табард з **золотим сонцем**, оторочка гірчично-жовта. Сонце — як на щиті щитоносця.

| Юніт | Файл | Стан |
|---|---|---|
| Ополченці | `militia.png` | потрібен |
| Списоносці | `spearman.png` | потрібен |
| Лучники | `archer.png` | є; промпт — щоб перегенерувати в тому ж наборі |
| Мечники | `swordsman.png` | потрібен |
| Арбалетники | `crossbowman.png` | потрібен |
| Щитоносці | `shieldbearer.png` | є; промпт — щоб перегенерувати в тому ж наборі |

### 3.1. Ополченці (`militia`, рівень I)

Селяни, що вперше взяли зброю: без обладунку, найдешевший юніт.

```
young peasant militiaman, simple undyed linen shirt and patched wool trousers, faded blue cloth sash with a small embroidered golden sun, leather belt with a pouch, worn leather shoes with foot wrappings, holding an old two-pronged wooden pitchfork in both hands, a short knife at the belt, determined but nervous expression, short messy hair, no helmet, no armor
```

### 3.2. Списоносці (`spearman`, рівень I)

Перша справжня піхота з казарми: стьобанка, простий шолом, довгий спис.

```
medieval spearman, padded quilted gambeson in brown linen, blue tabard with a golden sun emblem and mustard-yellow trim, simple round iron skullcap helmet, leather bracers, holding a tall ash-wood spear with a leaf-shaped iron head upright, small round wooden buckler on his back, sturdy leather boots, confident steady stance, short beard
```

### 3.3. Лучники (`archer`, рівень I)

```
medieval archer, quilted brown gambeson, dark blue hooded cloak with mustard trim, iron kettle hat helmet, drawing a long wooden recurve bow with an arrow nocked, leather quiver with arrows at the hip, leather bracers and tall leather boots, focused aiming expression
```

### 3.4. Мечники (`swordsman`, рівень II)

Кращі піхотинці: кольчуга з кузні, меч і щит.

```
veteran medieval swordsman, chainmail hauberk over padded gambeson, blue surcoat with a golden sun emblem and mustard-yellow trim, conical iron helmet with nasal guard and mail aventail, straight double-edged arming sword raised in a guard position, round wooden shield painted blue with a golden sun, leather belt and scabbard, leather boots with greaves, battle-hardened face, trimmed beard
```

### 3.5. Арбалетники (`crossbowman`, рівень II)

Повільні, але стріляють найдалі.

```
medieval crossbowman, brown quilted gambeson with riveted leather shoulder pieces, blue tabard with a golden sun emblem and mustard-yellow trim, iron chapel-de-fer helmet with wide brim, holding a heavy crossbow horizontally at the hip with both hands, wooden stock with trigger lever and short steel prod across the front, loaded bolt, square bolt case at the belt, tall blue pavise shield with a golden sun strapped on his back, leather boots, calm focused expression
```

### 3.6. Щитоносці (`shieldbearer`, рівень II)

```
medieval shieldbearer, scale-and-chainmail shoulder armor over a padded coat, blue tabard with mustard-yellow trim, iron spangenhelm helmet with mail neck guard, huge blue kite shield with a golden sun emblem held in front, long spear in the other hand, leather straps and belt pouch, wrapped leather leggings and boots, stern bearded face, immovable stance
```

## 4. Розбійники Вепра

**Геральдика:** жодної уніформи — латані речі, хутро, награбоване. Кольори — брудно-червоний, бурий, чорний. Знак — **кабанячий ікол** або грубо намальована **голова вепра** (отаман на прізвисько Вепр).

| Юніт | Файл | Де в місії |
|---|---|---|
| Ополченці-розбійники | `bandit_militia.png` | лісовий табір, залізна шахта, лігво |
| Списоносці-розбійники | `bandit_spearman.png` | лігво |
| Лучники-розбійники | `bandit_archer.png` | залізна шахта, лігво |

**Примітка:** зараз у грі розбійники мають ті самі типи юнітів, що й герой (`militia`, `spearman`, `archer`). Щоб показати їм окремі зображення, гра має вибирати спрайт за власником армії. Це невелика зміна в коді, коли дійде до графіки юнітів.

### 4.1. Ополченці-розбійники (`bandit_militia`)

```
ragged forest bandit, torn dirty linen shirt, patched brown wool cloak with a ratty fur collar, faded dark red rag tied around his arm, rope belt with a stolen pouch, holding a rusty hatchet and a crude wooden club, wild unkempt hair and beard, scar across the cheek, sneering expression, a boar tusk pendant on a cord around the neck
```

### 4.2. Списоносці-розбійники (`bandit_spearman`)

```
bandit spearman, mismatched stolen armor: dented iron skullcap and a battered leather jerkin with a few iron rings, dark red hooded mantle with a crudely painted black boar head, wolf fur over one shoulder, holding a long spear with a notched rusty blade, round wooden shield with cracked dark red paint, wrapped legs and worn boots, grim hostile glare
```

### 4.3. Лучники-розбійники (`bandit_archer`)

```
bandit archer, dark brown hooded cloak with a torn hem, cloth mask covering the lower face, dirty quilted vest, drawing a crude yew longbow with a black-fletched arrow nocked, quiver made of hide with tufts of fur, dark red armband with a boar tusk charm, leather boots caked with mud, narrowed predatory eyes
```

## 5. Якщо треба більше

- **Портрет для інтерфейсу:** замінити в стилі `full body, standing three-quarter view` на `bust portrait, head and shoulders, three-quarter view`, формат 1:1.
- **Варіанти тієї ж фігури:** взяти вдале зображення як **Character Reference** і генерувати з тим самим промптом, змінивши лише позу.
- **Отаман Вепр** у місії особисто не з'являється, тож його зображення поки не потрібне.

## 6. Ігровий світ у затишному яскравому стилі

**Референс:** `incoming-art/reference/cozy_world_style.webp` — яскраве село у фентезійному сеттингу з висоти пташиного польоту.

**Що в ньому головне:**
- **Ракурс:** камера високо, під кутом близько 45°, вид зверху-збоку; усе видно, нічого не перекрито.
- **Манера:** чиста 2D-ілюстрація з чіткими контурами, як у детальному піксель-арті, але без видимих пікселів. Об'єми — м'які плавні тіні, без фотореалізму.
- **Кольори:** насичена соковита зелень, медово-жовті солом'яні дахи, теплий бурий брус, бірюзова прозора вода, сірі камені з мохом.
- **Світло:** тепле надвечірнє сонце зліва згори, м'які теплі тіні, ліхтарі світяться.
- **Густий ліс** по краях кадру: ялини, берези, дуби.
- **Багато дрібних деталей:** квіти, гриби, ягідні кущі, пеньки, колоди, бочки, тини, дим із димарів, лілії на воді.
- **Настрій:** затишно й привітно, навіть небезпечні місця не похмурі.

**Увага:** цей стиль яскравіший і казковіший за нинішніх воїнів (§2: «muted earthy colors», без мультяшності) і за заставку меню. Якщо світ малювати так, воїнів теж варто перемалювати в цьому стилі, інакше вони виглядатимуть чужими на карті.

### 6.1. Як генерувати

- **Модель:** Lucid Origin або Leonardo Phoenix.
- **Style Reference:** завантажити `cozy_world_style.webp`, сила — Mid (High, якщо стиль «пливе»).
- **Формат:** сцени — 16:9 (наприклад, 1472 × 832); окремі об'єкти — 1:1; тайли землі — 1:1.
- **Промпт:** опис сцени чи об'єкта (§6.3–§6.5) + спільний блок стилю (§6.2). Негативний промпт — у поле **Negative Prompt**.
- На референсі є написи й кнопки інтерфейсу — негативний промпт їх прибирає. Якщо написи все одно з'являються, знизити силу Style Reference.

### 6.2. Спільні блоки

**Стиль світу (додавати в кінець кожного промпту):**

```
cozy bright fantasy game environment art, high-angle three-quarter top-down view, detailed hand-painted 2D illustration with crisp clean outlines, pixel-art-inspired sharpness without visible pixels, lush saturated greens, warm golden afternoon sunlight from the upper left, soft warm shadows, honey-yellow thatched roofs, warm brown timber, clear turquoise water, grey mossy rocks, dense forest of pines, birches and oaks, winding dirt paths, many small charming details: wildflowers, mushrooms, berry bushes, stumps, log piles, barrels, wattle fences, chimney smoke, cheerful inviting mood, medieval Eastern European countryside
```

**Негативний промпт:**

```
text, letters, words, labels, wooden signs with writing, user interface, UI, buttons, joystick, health bar, resource counters, icons, minimap, frame, border, watermark, logo, signature, photo, photorealistic, 3d render, dark, gloomy, desaturated, muted colors, night, heavy fog, blurry, lowres, noisy, fisheye, tilted horizon, modern buildings, cars, power lines, crowd of people, close-up character
```

### 6.3. Сцени

**Ешфорд — поселення гравця** (тло екрана поселення, 16:9):

```
a small fortified frontier village called Ashford on the bank of a river, a sturdy wooden palisade with two watchtowers, a modest stone keep with blue banners bearing a golden sun, a timber town hall with a bell tower in the centre, timber-framed cottages with thatched roofs, a farm with a golden wheat field, a vegetable garden and a scarecrow, cows and sheep in a fenced pasture, a water mill with a turning wheel, a wooden bridge over the river, a small quarry with cut stone blocks and a mine cart, several empty cleared building plots marked with low wattle fences, a few tiny villagers at work
```

**Долина Ешфорда — огляд краю** (заставка завантаження чи мапа місії, 16:9):

```
wide panoramic view of a green frontier valley, a winding turquoise river from the north with a wooden bridge and a shallow ford, a small walled village with blue sun banners on the western bank, rolling hills in the middle with an iron mine entrance, wooden supports and ore carts, a lumber camp with log piles in a dense forest to the south, a rocky outcrop with a stone quarry, a bandit camp hidden among grey rocky hills in the east with dark red banners showing a black boar head, dirt roads connecting everything, distant blue mountains on the horizon
```

### 6.4. Об'єкти для глобальної карти

**Додати до кожного промпту об'єкта (перед блоком стилю §6.2):**

```
single isolated map object, centered, standing on a small round patch of grass, plain light background, nothing else around
```

І прибрати з блоку стилю `dense forest of pines, birches and oaks, winding dirt paths`, щоб навколо не з'являвся ліс.

| Об'єкт | Файл | Промпт |
|---|---|---|
| Фортеця Ешфорд | `map/town.png` | `small fortified village with a wooden palisade, a stone keep and two thatched cottages, blue banners with a golden sun` |
| Лігво розбійників | `map/fortress.png` | `bandit hideout among grey rocks, a crude log stockade with sharpened stakes, a smoky campfire and a tattered tent, dark red banner with a black boar head` |
| Залізна шахта | `map/mine_iron.png` | `iron mine entrance in a rocky hillside, wooden support beams, a mine cart with dark ore on rails, a small pile of iron ore` |
| Лісовий табір | `map/mine_wood.png` | `woodcutters' camp, a small timber hut, neat stacks of logs, a chopping block with an axe, a few cut stumps` |
| Каменоломня | `map/mine_stone.png` | `small stone quarry, a cut grey rock face, stacked stone blocks, a wooden crane and a cart` |
| Ялини | `map/deco/pine_1.png` | `a cluster of three tall dark green fir trees` |
| Береза й дуб | `map/deco/oak_1.png` | `a round leafy oak tree and a white birch tree together` |
| Пагорб | `map/deco/hill.png` | `a low grassy hill with a few grey rocks and wildflowers` |
| Гора | `map/deco/mountain_big.png` | `a steep grey rocky mountain with green moss and a few fir trees at the base` |
| Очерет | `map/deco/reeds.png` | `a small marshy puddle with cattails, reeds and lily pads` |

### 6.5. Тайли землі

Зараз траву, воду, болото й дорогу малює код (`terrainPainter.ts`). Щоб замінити їх текстурами, треба окрема зміна в коді. Промпти — на випадок, якщо вирішимо це зробити (формат 1:1):

```
seamless tileable top-down texture of <ground>, flat even lighting, no objects, no perspective, hand-painted 2D game texture, saturated cozy colors
```

Замість `<ground>`: `lush green grass with tiny wildflowers` (трава), `packed light brown dirt road with small pebbles` (дорога), `clear turquoise shallow water with soft ripples` (вода), `muddy green swamp with small puddles and moss` (болото).

### 6.6. Іконки ресурсів

**Референс:** `incoming-art/reference/cozy_resource_bar.png` — дерев'яна панель із мохом і заклепками; на ній великі іконки (колоди, камінь, колосся, злиток) і жирні світлі числа з темним контуром.

Поки зображень немає, гра малює іконки сама (SVG у `src/presentation/ui/ResourceIcon.tsx`). Готові картинки замінять їх.

**Налаштування:** формат 1:1, Style Reference — `cozy_resource_bar.png` (сила Mid). Результат класти в `incoming-art/resources/<файл>.png`.

**Спільний блок (додавати в кінець кожного промпту):**

```
single game resource icon, chunky cartoon shape with a thick dark brown outline, bright saturated colors, soft gradient shading, small white highlight, cozy fantasy mobile game UI style, centered, isolated on plain white background, no text, no shadow, no frame
```

**Негативний промпт:** `text, numbers, letters, frame, border, background scenery, multiple objects scattered, photo, realistic, 3d render, blurry, lowres`

| Ресурс | Файл | Промпт |
|---|---|---|
| Золото | `gold.png` | `a small stack of shiny gold coins with a few coins leaning in front` |
| Деревина | `wood.png` | `three cut wooden logs stacked in a pyramid, light round log ends with tree rings, brown bark` |
| Камінь | `stone.png` | `a chunky grey stone block with light facets and a small crack` |
| Залізо | `iron.png` | `a single shiny steel-grey iron ingot, trapezoid bar shape, bright top face` |
| Їжа | `food.png` | `a golden wheat sheaf with plump grains tied with a straw band` |
| Населення | `population.png` | `two cheerful villager heads side by side, a man in a blue hood and a woman with a green headscarf, simple shoulders` |


**Кінець документа ART_PROMPTS.md, версія 1.2.**
