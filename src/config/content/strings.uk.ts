/**
 * Словник текстів інтерфейсу (TECHNICAL_DESIGN.md §11, OPEN_QUESTIONS.md P-07).
 * Усі тексти UI беруться звідси, а не пишуться безпосередньо в JSX.
 */
export const strings = {
  game: {
    title: 'Ельдаріон: Спадок Королів',
    titleShort: 'Ельдаріон',
    subtitle: 'Спадок Королів',
    tagline: 'Покрокова фентезійна стратегія',
  },

  common: {
    close: 'Закрити',
    cancel: 'Скасувати',
    back: 'Назад',
    done: 'Готово',
    reset: 'Скинути',
    version: 'Версія',
  },

  loading: {
    status: 'Завантаження ресурсів…',
    ready: 'Готово',
    pressToContinue: 'Натисніть, щоб продовжити',
    errorTitle: 'Не вдалося завантажити ресурси гри',
    errorHint: 'Перевірте з\'єднання та спробуйте ще раз.',
    retry: 'Спробувати знову',
    tips: [
      'Кожен найнятий воїн — це робочі руки, яких більше немає в поселенні.',
      'Будівлі конкурують за обмежені слоти замку. Обирайте обачно.',
      'Атака з флангу завдає більшої шкоди.',
      'Склад збільшує місткість кожного ресурсу на 100 одиниць.',
      'Стрільці не отримують відповіді на свою атаку.',
    ],
  },

  intro: {
    label: 'Вступний ролик',
    skip: 'Пропустити',
    skipHint: 'Esc / Пробіл',
  },

  menu: {
    ariaLabel: 'Головне меню',
    items: {
      newGame: 'Нова гра',
      continue: 'Продовжити',
      settings: 'Налаштування',
      extras: 'Додатково',
      exit: 'Вихід',
    },
  },

  newGame: {
    missionLabel: 'Місія 1',
    missionTitle: '«Вигнанець»',
    missionText:
      'Після перевороту ви втратили родові землі. З невеликим загоном воїнів і групою цивільних ' +
      'ви знаходите занедбану прикордонну фортецю біля річки. Розбійники тримають сусідні землі — ' +
      'відновіть фортецю, зберіть військо й поверніть собі ці краї.',
    objectivesTitle: 'Цілі',
    objectives: [
      'Повернути залізну шахту',
      'Знищити лігво розбійників',
      'Встигнути до кінця 30-го ходу',
    ],
    difficultyLabel: 'Складність',
    difficultyNormal: 'Нормальна',
    start: 'Почати кампанію',
    heroNameLabel: "Ім'я героя",
    heroNameHint: "Літери, пробіли, апостроф або дефіс — до 24 символів.",
  },

  continueGame: {
    slotLabel: 'Слот',
    emptySlot: 'Порожній слот',
    noSaves: 'Збережених ігор ще немає.',
    load: 'Завантажити',
    devNote: 'Збереження та завантаження з\'являться на Етапі 8 роадмапу.',
  },

  settings: {
    audioSection: 'Звук',
    musicVolume: 'Музика',
    effectsVolume: 'Звукові ефекти',
    displaySection: 'Екран',
    fullscreen: 'Повноекранний режим',
    fullscreenUnavailable: 'Повноекранний режим недоступний у цьому браузері.',
    showIntro: 'Показувати вступний ролик',
    languageSection: 'Мова',
    language: 'Мова інтерфейсу',
    languageUkrainian: 'Українська',
    audioNote: 'Музика та звуки з\'являться пізніше; гучність уже зберігається.',
  },

  extras: {
    tabs: {
      about: 'Про гру',
      gallery: 'Галерея',
      controls: 'Керування',
    },
    aboutText: [
      'Ельдаріон — материк давніх королівств, лісових доменів і гірських фортець. Близько 80 років тому ' +
        'маги імперії Арден спробували підкорити Серце Світу, і ритуал спричинив Великий Розлом.',
      'Відновіть фортецю, забезпечте людей, сформуйте військо та визначте долю Серця Світу.',
    ],
    galleryItems: [
      { id: 'mainMenu', caption: 'Столиця над водоспадами' },
      { id: 'loadingScreen', caption: 'Варта на скелі' },
    ],
    controls: [
      { keys: 'Esc / Пробіл', action: 'Пропустити вступний ролик' },
      { keys: '↑ / ↓', action: 'Вибір пункту меню' },
      { keys: 'Enter / Пробіл', action: 'Підтвердити' },
      { keys: 'Tab', action: 'Перехід між елементами вікна' },
      { keys: 'Esc', action: 'Закрити вікно' },
    ],
  },

  exit: {
    question: 'Вийти з гри?',
    hint: 'Незбережений прогрес буде втрачено.',
    confirm: 'Вийти',
    farewellTitle: 'Дякуємо за гру!',
    farewellText:
      'Браузер не дозволив грі закрити цю вкладку, бо в ній були інші сторінки. Закрийте її вручну: Ctrl+W (⌘+W на Mac).',
    returnToGame: 'Повернутися до гри',
  },

  gameScreen: {
    campaign: 'Кампанія «Вигнанець»',
    turn: 'Хід',
    placeholder:
      'Глобальна карта, поселення та битви з\'являться на наступних етапах роадмапу.',
    toMenu: 'Головне меню',
  },

  resources: {
    gold: { name: 'Золото', icon: '🪙' },
    wood: { name: 'Деревина', icon: '🪵' },
    stone: { name: 'Камінь', icon: '🪨' },
    iron: { name: 'Залізо', icon: '⛓️' },
    food: { name: 'Їжа', icon: '🌾' },
  },

  buildings: {
    town_hall: { name: 'Ратуша', icon: '🏛️', description: 'Серце поселення: податки й житло на 50 мешканців.' },
    farm: { name: 'Ферма', icon: '🌾', description: '2 їжі на працівника за хід. Працює навіть під час голоду.' },
    sawmill: { name: 'Лісопилка', icon: '🪚', description: '1 деревина на працівника за хід.' },
    quarry: { name: 'Каменоломня', icon: '⛏️', description: '1 камінь на працівника за хід.' },
    iron_mine: { name: 'Залізна шахта', icon: '⚒️', description: '1 залізо на кожних 2 працівників за хід.' },
    warehouse: { name: 'Склад', icon: '📦', description: '+100 місткості кожного ресурсу.' },
    barracks: { name: 'Казарма', icon: '⚔️', description: 'Найм військ, списи й луки.' },
    forge: { name: 'Кузня', icon: '🔨', description: 'Мечі, щити, арбалети. До 4 працівників.' },
    market: { name: 'Ринок', icon: '⚖️', description: 'Купівля й продаж ресурсів за золото.' },
  } as Record<string, { name: string; icon: string; description: string }>,

  campaign: {
    mapTab: 'Карта',
    settlementTab: 'Поселення',
    viewsLabel: 'Вигляд',
  },

  map: {
    canvasLabel: 'Глобальна карта: клацніть на підсвічену клітину, щоб перемістити армію героя',
    heroTitle: 'Герой',
    movement: 'Запас руху',
    army: 'Армія',
    morale: 'мораль',
    skillsTitle: 'Навички',
    skills: { tactics: 'Тактика', logistics: 'Логістика', management: 'Управління' } as Record<string, string>,
    skillHints: {
      tactics: '+10% шкоди загонів',
      logistics: '+1 очко руху',
      management: '+10% золота ратуші',
    } as Record<string, string>,
    cellTitle: 'Клітина',
    cellHint: 'Наведіть курсор на клітину карти.',
    moveCost: 'Вартість руху',
    impassable: 'Непрохідно',
    road: 'дорога',
    clickToMove: 'Клацніть, щоб піти сюди',
    tooFar: 'Не вистачає очок руху цього ходу',
    battleRequired: "Тут ворожа армія — бій з'явиться на Етапі 6",
    owner: { player: 'ваш', enemy: 'розбійники', neutral: 'нічий' } as Record<string, string>,
    guard: 'Охорона',
    guardUnknown: 'невідома',
    guardSizes: { small: 'невеликий загін', medium: 'загін', large: 'велике військо' } as Record<string, string>,
    income: 'Дохід',
    perTurn: 'за хід',
    captured: 'Захоплено',
    terrain: {
      plain: 'Рівнина', forest: 'Ліс', hill: 'Пагорби', swamp: 'Болото',
      mountain: 'Гори', water: 'Річка', ford: 'Брід', bridge: 'Міст',
    } as Record<string, string>,
    objects: {
      stone_outcrop: "Кам'яне джерело",
      lumber_camp: 'Лісовий табір',
      iron_mine: 'Залізна шахта',
      bandit_lair: 'Лігво розбійників',
    } as Record<string, string>,
  },

  units: {
    militia: 'Ополченці',
    spearman: 'Списоносці',
    archer: 'Лучники',
    swordsman: 'Мечники',
    crossbowman: 'Арбалетники',
    shieldbearer: 'Щитоносці',
  } as Record<string, string>,

  settlement: {
    tier: 'Рівень',
    tierNames: { 1: 'Прикордонне поселення', 2: 'Укріплене містечко', 3: 'Замок', 4: 'Королівська цитадель' } as Record<
      number,
      string
    >,
    population: 'Населення',
    freeWorkers: 'вільних',
    endTurn: 'Завершити хід',
    slot: 'Слот',
    slotsTitle: 'Будівлі фортеці',
    emptySlot: 'Вільна ділянка',
    lockedSlot: 'Заблокована ділянка',
    build: 'Будувати',
    unlock: 'Розчистити',
    unlockQueued: 'Розчищається',
    constructing: 'Будується',
    workers: 'Працівники',
    addWorker: 'Додати працівника',
    removeWorker: 'Зняти працівника',
    demolish: 'Знести',
    demolishTitle: 'Знести будівлю?',
    demolishRefund: 'Повернеться',
    demolishNote: 'Працівники повернуться в резерв. Те, що не вміститься на склад, пропаде.',
    buildTitle: 'Будівництво',
    buildTime: 'Час',
    turnsShort: 'х.',
    requiresTier: 'Потрібен рівень',
    queueTitle: 'Будівельна черга',
    queueEmpty: 'Черга порожня.',
    queueUnlock: 'Розчистка слота',
    queueUpgrade: 'Підвищення до рівня',
    upgradeTitle: 'Рівень фортеці',
    upgradeTo: 'Підвищити до рівня',
    upgradeRequirements: 'Активних будівель',
    upgradeMissing: 'Потрібно',
    upgradeQueued: 'Підвищення вже в черзі.',
    upgradeMax: 'Найвищий рівень у цій версії гри.',
    marketTitle: 'Ринок',
    marketUnavailable: 'Збудуйте ринок (рівень II), щоб торгувати.',
    marketLimit: 'Ліміт на хід',
    buy: 'Купити',
    sell: 'Продати',
    reportTitle: 'Підсумки ходу',
    reportEmpty: 'Завершіть хід, щоб побачити підсумки.',
    reportCompleted: 'Завершено',
    reportOverflow: 'Не вмістилося на склад',
    reportFoodDeficit: 'Голод! Їжі не вистачило — виробництво знизилося.',
    reportGoldDeficit: 'Бракує золота на утримання армії.',
    reportGrowth: 'Населення зросло',
    close: 'Закрити',
  },

  errors: {
    INSUFFICIENT_RESOURCES: 'Не вистачає ресурсів',
    QUEUE_FULL: 'Будівельна черга заповнена',
    TIER_TOO_LOW: 'Потрібен вищий рівень фортеці',
    BUILDING_LIMIT_REACHED: 'Таку будівлю вже збудовано',
    SLOT_OCCUPIED: 'Ділянка зайнята',
    SLOT_LOCKED: 'Ділянку ще не розчищено',
    SLOT_NOT_LOCKED: 'Ділянку вже розчищено',
    SLOT_UNLOCK_ALREADY_QUEUED: 'Ця ділянка вже розчищається',
    UPGRADE_ALREADY_QUEUED: 'Підвищення вже в черзі',
    UPGRADE_REQUIREMENTS_NOT_MET: 'Вимоги до підвищення не виконано',
    MAX_TIER_REACHED: 'Найвищий рівень у цій версії гри',
    BUILDING_NOT_DEMOLISHABLE: 'Цю будівлю не можна знести',
    BUILDING_NOT_ACTIVE: 'Будівля ще не готова',
    NOT_ENOUGH_FREE_WORKERS: 'Немає вільних мешканців',
    WORKER_CAPACITY_EXCEEDED: 'Усі робочі місця зайняті',
    NOT_ENOUGH_ASSIGNED_WORKERS: 'Тут нікого знімати',
    MARKET_REQUIRED: 'Потрібен ринок',
    MARKET_LIMIT_EXCEEDED: 'Ліміт ринку на цей хід вичерпано',
    STORAGE_FULL: 'Не вміститься на склад',
    RESOURCE_NOT_TRADABLE: 'Цим ресурсом не торгують',
    NOT_ENOUGH_MOVEMENT: 'Не вистачає очок руху',
    TERRAIN_IMPASSABLE: 'Сюди не пройти',
    BATTLE_REQUIRED: "Тут ворожа армія — бій з'явиться на Етапі 6",
    ALREADY_THERE: 'Армія вже тут',
    OUT_OF_BOUNDS: 'За межами карти',
    ARMY_STATIONARY: 'Ця армія не рухається',
    unknown: 'Дію не виконано',
  } as Record<string, string>,
} as const;
