/**
 * Every string a person reads, in one place.
 *
 * AD-18 and AD-4: an exception, a `ProblemDetails` body and a warning all carry a code from
 * `DiagnosticCodes` and never Ukrainian text. This file is the other half of that bargain —
 * the only place the text exists. A component that writes a sentence of its own breaks the
 * arrangement quietly, so `uk.test.ts` holds the `codes` keys below equal to the core's
 * registry, and no component may hold a literal.
 *
 * The voice of EXPERIENCE.md: short, на «ти», and an error says what happened and what to do.
 */

/**
 * One Ukrainian text per code of `FitFix.Core.Diagnostics.DiagnosticCodes`. The keys are the
 * codes themselves, spelled as the registry spells them, because that is what the interface
 * is handed — a response says `GPS_STALL_DETECTED` and this is where it becomes a sentence.
 */
export const codeTexts = {
  // --- Warnings: the repair worked, with a caveat.
  NO_ORIGINAL_GPS:
    'У тренуванні немає жодної GPS-точки, тож прив’язати трек ні до чого. Дистанцію розподілено рівномірно за часом.',
  GPS_STALL_DETECTED:
    'GPS завис посеред тренування — саме те, що ми вміємо лагодити. Далі дистанцію взято з треку.',
  FEW_ANCHORS:
    'Збіглося надто мало точок, тож більшу частину дистанції розраховано, а не виміряно. Перевір результат на карті.',
  POSITIONS_DISCARDED:
    'Частину координат відкинуто: за ними ти рухався фізично неможливо швидко. На решту результату вони не впливали.',
  TRACK_FAR_FROM_ORIGINAL:
    'Жодна точка тренування не збіглася з треком, і він проходить далеко від місця старту. Схоже, це різні маршрути — перевір, чи не переплутав файли.',
  TRACK_LONGER_THAN_ACTIVITY:
    'Трек довший, ніж можна пройти за час цього тренування. Ми обрізали його до правдоподібної довжини — нижче обери, що робити.',
  TRACK_IS_A_FRAGMENT:
    'Трек покриває лише частину маршруту, тож ми перемалювали одну ділянку тренування, а решту ' +
    'лишили такою, якою її записав годинник. Перевір ділянку нижче: якщо це не вона — схоже, ' +
    'трек не від цього забігу.',

  // --- Errors: the core refuses the input.
  NOT_A_FIT_FILE:
    'Це не схоже на FIT-файл. Спробуй експортувати оригінал зі Strava або Garmin Connect.',
  FIT_INTEGRITY_FAILED:
    'FIT-файл пошкоджено — він не пройшов перевірку цілісності. Завантаж його з годинника чи сервісу ще раз.',
  FIT_HAS_NO_RECORDS:
    'У цьому FIT немає записів активності, лише службові дані. Потрібен файл самого тренування.',
  ACTIVITY_FORMAT_UNKNOWN:
    'Не вдалося розпізнати формат тренування. Підходять FIT, GPX і TCX з годинника чи зі Strava.',
  ACTIVITY_HAS_NO_TIME:
    'У цьому файлі точки без часу, тож немає що зберегти: це схоже на маршрут, а не на тренування. Маршрут клади в «Еталонний трек», а сюди — тренування з годинника.',
  ACTIVITY_HAS_NO_RECORDS:
    'У цьому файлі немає жодної точки тренування. Потрібен файл самого тренування.',
  TRACK_TOO_FEW_POINTS:
    'У треку менше двох точок із координатами, тож маршруту в ньому немає. Візьми файл із повним маршрутом.',
  TRACK_WITHOUT_DISTINCT_POINTS:
    'Усі точки треку стоять в одному місці — маршруту з них не вийде. Схоже, трек записався на місці.',
  TRACK_FORMAT_UNKNOWN: 'Не вдалося розпізнати формат треку. Підходять FIT, GPX і TCX.',
  TRACK_ATTACHES_NOWHERE:
    'Не вдалося прикласти трек до цього тренування: його кінці або ніде не збігаються з твоїм ' +
    'маршрутом, або між ними більше кілометрів, ніж ти пробіг за цей час. Трек може покривати ' +
    'лише частину тренування, але мусить збігтися хоч десь — перевір, чи це файли одного забігу.',
  ACTIVITY_TOO_FEW_RECORDS:
    'У тренуванні менше двох записів, тож у нього немає тривалості. Потрібен файл довшої активності.',
  ACTIVITY_WITHOUT_ELAPSED_TIME:
    'Усі записи тренування позначені одним і тим самим часом, тож розтягувати трек ні на що. Спробуй експортувати файл ще раз.',
  ACTIVITY_TOO_MANY_LAPS:
    'У тренуванні більше кіл, ніж уміщує FIT-файл. Такий файл не вдасться зібрати.',
  SUMMARY_SERIES_MISMATCH:
    'Підсумки не збігаються з даними, за якими їх порахували. Це наша помилка, а не твого файлу — напиши нам.',
  SUMMARY_WITHOUT_RECORDS: 'Немає жодного запису, з якого можна порахувати підсумки.',
  SUMMARY_WITHOUT_LAPS:
    'У підсумку не виявилося жодного кола, а без нього Strava може не прийняти файл.',
  DISTANCE_SERIES_IMPLAUSIBLE:
    'Розрахована дистанція не дотягує до кінця треку, і фініш на ньому вийшов би стрибком. Перевір, чи це справді маршрут цього тренування.',

  // --- The shell's own codes: about the request, never about the data in it.
  FILE_TOO_LARGE:
    'Файл завеликий для сервісу. Експортуй окремо те тренування, яке треба виправити.',
  INTERNAL_ERROR: 'Щось пішло не так на нашому боці. Спробуй ще раз.',
  ROUTE_NOT_FOUND: 'Такої сторінки немає.',
  REQUEST_MALFORMED:
    'Запит дійшов не повністю — найчастіше це обірване завантаження. Спробуй ще раз.',
  METHOD_NOT_ALLOWED: 'Цей запит сервіс не приймає.',
  TOO_MANY_REQUESTS:
    'Запитів до сервісу поки забагато — з твоїми файлами все гаразд. Зачекай трохи й спробуй ще раз.',
  REQUEST_TIMED_OUT:
    'Сервіс не дочекався власної відповіді. Спробуй ще раз — якщо повториться, напиши нам.',
  MEDIA_TYPE_NOT_SUPPORTED:
    'Сервіс не вміє читати запит у такому вигляді. Додай файл через форму на сторінці.',
  CLIENT_DISCONNECTED: 'З’єднання обірвалося до того, як прийшла відповідь. Спробуй ще раз.',
  INSPECT_ROLE_INVALID:
    'Незрозуміло, чим має бути цей файл — оригіналом чи треком. Обери його ще раз.',
  FILE_MISSING: 'Файл не додано. Обери файл.',
  TOO_MANY_FILES: 'В одну зону можна додати лише один файл.',
  TRACK_LENGTH_MODE_INVALID:
    'Невідомий режим довжини треку. Онови сторінку й спробуй ще раз.',
  TRACK_COVERAGE_MODE_INVALID:
    'Невідомий режим покриття треку. Онови сторінку й спробуй ще раз.',
  TRACK_SEGMENTS_MODE_INVALID:
    'Невідомий режим читання сегментів треку. Онови сторінку й спробуй ще раз.',
} as const;

/** A code the interface can look up — the keys of {@link codeTexts}, nothing wider. */
export type DiagnosticCode = keyof typeof codeTexts;

/**
 * The units and separators a number is written with, for `format.ts`. One decision read from two
 * places — a dropzone and the result screen — rather than two literals that can diverge, which is
 * the same arrangement the design tokens are under.
 */
const units = {
  kilometres: 'км',
  perKilometre: '/км',
  kilometresPerHour: 'км/год',
  decimalSeparator: ',',
} as const;

/**
 * A request that never arrived. Said about the service and never about a file, and said in one
 * voice whether it was a zone or the repair that asked.
 */
const unreachable = 'Не вдалося звернутися до сервісу. Перевір зв’язок і спробуй ще раз.';

/** The watch recorded no distance, which is not the same claim as zero metres. */
const noRecordedDistance = 'Годинник не записав дистанцію';

/**
 * What a failure reads as when the dictionary has no sentence of its own for it, and the words of
 * the attempt that follows. Said in one voice wherever a failure appears, which is why `errors.ts`
 * reads `unexpected` from here and no component writes its own version of it.
 *
 * An unregistered code is our bug and not the person's, so the sentence says what to do rather
 * than naming the code — the code travels in `data-code`, where support can read it (Story 2.7).
 */
const errors = {
  /** A code `codeTexts` does not know. The code itself never reaches the sentence. */
  unexpected: 'Щось пішло не так. Онови сторінку й спробуй ще раз, а якщо повториться — напиши нам.',
  /** The attempt offered beside a request that never arrived (EXPERIENCE.md, State Patterns). */
  retry: 'Спробувати ще',
} as const;

export const uk = {
  hero: {
    /** The tag above the poster headline (2026-11-30). */
    tag: 'Для тих, хто тренується під РЕБ',
    title: 'Поверни свій трек',
    lede:
      'Час, пульс і каденс залишаємо твої, а маршрут і дистанцію беремо з правильного треку. На виході — FIT, який Strava приймає як є.',
  },

  dropzones: {
    /** The file whose time and sensors the repair keeps. */
    original: {
      title: 'Кинь сюди тренування з битим GPS',
      hint: 'FIT, GPX або TCX з годинника чи зі Strava',
      role: 'Звідси — час, пульс, каденс',
      prompt: 'Перетягни файл або натисни, щоб обрати',
      pick: 'Обрати оригінальне тренування: FIT, GPX або TCX з годинника чи зі Strava',
    },
    /** The file whose geometry the repair borrows. */
    track: {
      title: 'Кинь файл маршруту',
      hint: 'FIT, GPX або TCX з правильним маршрутом',
      role: 'Звідси — маршрут і дистанція',
      prompt: 'Перетягни файл або натисни, щоб обрати',
      pick: 'Обрати еталонний трек: FIT, GPX або TCX з правильним маршрутом',
    },
    /** Shown once a file is in the zone, beside what the service understood about it. */
    clear: 'Прибрати файл',
  },

  /**
   * What a zone says about the file it was given (Story 2.5). Shared by both zones on purpose:
   * these label the service's answer, and a label that existed twice would let the two zones
   * name one quantity differently. The role-specific words stay in `dropzones` above.
   */
  inspection: {
    /** While `/api/inspect` is being asked. */
    reading: 'Читаємо файл…',
    /** The bottom line of a zone that already holds a file — and the way out of a refusal. */
    another: 'Обрати інший файл',
    /** The request never arrived. About the service, never about the file (see `codes`). */
    unreachable,

    // --- The original's own quantities.
    startedAt: 'Початок',
    duration: 'Тривалість',
    recordedDistance: 'Дистанція на годиннику',
    /** `recordedDistanceMeters` is null: the device measured nothing, which is not zero. */
    noDistance: noRecordedDistance,

    // --- The track's.
    length: 'Довжина треку',
    points: 'Точок у треку',
    format: 'Формат',

    /** The units and the separator a number is written with here. */
    kilometres: units.kilometres,
    decimalSeparator: units.decimalSeparator,
  },

  /**
   * What the service does with the two files (docs/PRIVACY.md is the English original). The
   * first sentence is the whole answer; the rest is there for whoever wants it. Every claim
   * here is one the service keeps by construction — nothing is written, because there is
   * nowhere to write it (AD-3), and the log line has no field for a coordinate or an address
   * (AD-9).
   */
  privacy: {
    summary: 'Файли обробляються в пам’яті й ніде не зберігаються.',
    more: 'Докладніше',
    points: [
      'Обидва файли приходять через HTTPS, живуть у пам’яті стільки, скільки триває один запит, і зникають разом із ним.',
      'Сервіс не пише на диск нічого: файлова система контейнера доступна лише для читання, а завантажений файл тримається в пам’яті саме для того, щоб не лягти у тимчасовий файл.',
      'Виправлений FIT приходить у відповіді й не лишається ніде. Закриєш вкладку — його треба буде зробити заново.',
      'У логах — один рядок на запит: метод, маршрут, код відповіді, тривалість і розмір у байтах. Ні координат, ні назв файлів, ні того, що всередині, ні твоєї IP-адреси.',
      'IP-адреса потрібна лише для того, щоб порахувати запити з одного місця й не дати комусь одному завалити сервіс. Ці лічильники живуть у пам’яті хвилини й нікуди не пишуться.',
      'Жодних акаунтів, кук, аналітики й сторонніх скриптів. Реєструватися ніде не треба.',
      'Карту малює твій браузер, а підкладку він просить у OpenStreetMap — тож OpenStreetMap бачить запити на плитки тієї околиці, де проходить маршрут. Сервіс не передає туди ні файлів, ні чогось про тебе.',
      'Зі Strava сервіс не з’єднаний і доступу до неї не просить: файл ти експортуєш сам і заливаєш сам.',
      'Це бета, яку робить одна людина. Вона може зламатися або згаснути — тримай оригінальний файл при собі.',
    ],
    contact: 'Щось не так або є питання —',
    contactLabel: 'напиши в issues',
    contactHref: 'https://github.com/illia-miatka/TrackBack/issues',
    mapIssue: 'Помилка на самій карті — стежка не та, назва неправильна —',
    mapIssueLabel: 'повідом OpenStreetMap',
    mapIssueHref: 'https://www.openstreetmap.org/fixthemap',
  },

  howItWorks: {
    title: 'Як це працює',
    steps: [
      {
        title: 'Даєш тренування і маршрут',
        body: 'Тренування з битим GPS. А маршрут — це файл, на якому він записаний правильно, або зламана ділянка, яку ти домалюєш просто на карті.',
      },
      {
        title: 'Зводимо їх за часом',
        body: 'Кожну живу GPS-точку оригіналу накладаємо на маршрут, а проміжки між ними розраховуємо. Що змінилось, видно на карті й на графіку.',
      },
      {
        title: 'Забираєш готовий FIT',
        body: 'Заливаєш у Strava — дистанція й темп нарешті правдиві. Файли ніде не зберігаються.',
      },
    ],
  },

  /**
   * The first screen asks one thing at a time (Story 8.4): the original, then the route. Each step
   * is labelled in words, so the big number beside it can stay decorative.
   */
  steps: {
    of: 'з',
    original: 'Оригінал',
    route: 'Маршрут',
    /** Read as one phrase by a screen reader: «Крок 1 з 2 · Оригінал». */
    step: 'Крок',
  },

  /**
   * Why this service exists, said once at the foot of the page. A hook for the people it is for:
   * the athletes who train under alarms and shelling that make a GPS lie.
   */
  solidarity: {
    line: 'Зроблено в Україні — для тих, хто тренується попри тривоги й обстріли, через які GPS бреше.',
    slogan: 'Слава Україні!',
    support: 'Підтримати Україну',
    /** The name of the place `support` leads to: the state's own fundraising platform. */
    supportTarget: 'United24',
  },

  /** Which build the page is served by (Story 8.1), at the foot, in a bug report's words. */
  build: {
    label: 'Версія',
    /** A run that was not built as the image: no commit is known, and none is invented. */
    local: 'локальна збірка',
  },

  /** The way in with no route file (Story 6.2): draw the broken stretch on a map instead. */
  entry: {
    draw: 'Немає файлу? Домалюй зламану ділянку на карті',
    /** After the draw link when there are several stretches: «ділянок: 2». */
    stretches: 'ділянок',
    /** The end of a stretch that runs to the finish. */
    toEnd: 'кінець',
    /** Why the way in with no route file is not there, said under the zones (Story 6.3). */
    nothingToDraw: {
      noGps: 'У цьому файлі немає жодної GPS-позиції, тож домалювати нема від чого. Потрібен файл маршруту.',
      held: 'Сервіс не бачить у цьому файлі, де GPS зламався, тож малювати нічого. Додай файл маршруту.',
      noneTrusted:
        'Жодній GPS-позиції в цьому файлі не можна вірити, тож на карті нема від чого малювати. Додай файл маршруту.',
    },
  },

  repair: {
    action: 'Виправити трек',
    /** Why the button is still disabled — said once, under it, not inside it. */
    /** The button while the request is in flight (EXPERIENCE.md, State Patterns). */
    working: 'Вирівнюю…',
    /** The repair never reached the service. About the service, never about either file. */
    unreachable,
  },

  /**
   * The result state (Story 2.6): before → after, the warnings above the numbers, the file and
   * the way back to two empty zones. The map, the chart and the zone bar are Epic 3.
   */
  result: {
    title: 'Трек повернуто',
    /** The tag above the result's headline, followed by the original's file name. */
    tag: 'Готово',
    /** The two numbered sections under the scoreboard (Story 8.8). */
    sections: { route: 'Маршрут', pace: 'Темп і пульс', speed: 'Швидкість і пульс' },
    lede: 'Час, пульс і каденс залишилися твої — змінилися маршрут і дистанція.',
    /** Said while the screen's own code is still arriving, which is a moment after the repair. */
    loading: 'Готую результат…',

    /** The two sides of every metric, named so the arrow is not the only thing saying which. */
    before: 'Було',
    after: 'Стало',

    distance: 'Дистанція',
    time: 'Час',
    pace: 'Темп',
    /** The third row for a cyclist, and the fourth for anybody whose strap recorded a heart. */
    speed: 'Швидкість',
    heartRate: 'Пульс',

    /** The watch recorded no distance, so the "before" column has no distance and no pace. */
    noDistance: noRecordedDistance,
    noPace: 'Невідомо',

    /** The warnings above the numbers, and the two severities spelled out beside the colour. */
    warnings: 'Попередження',
    blocking: 'Важливо',
    info: 'До уваги',

    /**
     * The fragment gate (Story 5.2): which stretch was redrawn, the confirmation it waits for, and
     * what is being withheld meanwhile. The numbers themselves come from the answer — `redrawn` is
     * the label beside them, never a sentence with a number in it (AD-14).
     */
    redrawn: 'Перемальована ділянка',
    /** The label when several stretches were redrawn (Story 7.3). */
    redrawnMany: 'Перемальовані ділянки',
    /**
     * Said beside the stretch once it is confirmed (Story 5.3): what the repair did not touch. A
     * label like `redrawn`, with no number in it (AD-14).
     */
    keptOwn: 'Поза цією ділянкою координати, висота й дистанція лишаються такими, як їх записав годинник.',
    /** Why there is no file to take yet. Said once, under the callout, not inside the button. */
    withheld: 'Файл буде доступний, щойно підтвердиш ділянку.',
    confirmFragment: 'Так, це потрібна ділянка',
    /** The other answer: the detector was wrong and the track is the whole route after all. */
    rejectFragment: 'Ні, це цілий маршрут',
    /** The button while the repair is being asked again with the confirmation (AD-22). */
    confirming: 'Підтверджую…',
    /** The repeated request never arrived or was refused; the result on screen is untouched. */
    confirmFailed: 'Не вдалося підтвердити ділянку. Спробуй ще раз.',
    /** The decision about a track longer than the activity could have covered (Story 3.5). */
    longTrack: {
      trackLength: 'Довжина треку',
      usedLength: 'Використано',
      hint: 'Обрізана довжина — це те, що можна пройти за час тренування. Повна дає більшу дистанцію й швидший темп: обирай її, лише якщо впевнений, що трек правильний.',
      withheld: 'Файл буде доступний, щойно ти обереш довжину.',
      keepTrimmed: 'Лишити обрізаний',
      trustTrack: 'Довіряти треку повністю',
      choosing: 'Перераховую…',
      failed: 'Не вдалося перерахувати. Нічого не втрачено, спробуй ще раз.',
    },

    /** The decision about a track that attached nowhere (the far-from-original gate). */
    farTrack: {
      distance: 'Трек проходить від місця старту',
      unknownDistance: 'Відстань від старту до треку невідома.',
      hint: 'Якщо це не той маршрут, швидкий темп і дистанція будуть вигадані. Підтверджуй, лише якщо впевнений, що трек саме від цього тренування.',
      withheld: 'Файл буде доступний, щойно ти підтвердиш трек.',
      confirm: 'Так, це мій трек',
      confirmed: 'Трек підтверджено',
    },

    download: 'Завантажити FIT',
    startAgain: 'Почати знову',
    /** The row EXPERIENCE.md asks for beside the download: disabled, and saying why (Epic 4). */
    strava: 'Залити у Strava — незабаром',

    /**
     * The route map (Story 3.2). Everything Leaflet would have written in English is here: its
     * zoom titles, its attribution prefix and its popup close button are all replaced by these.
     */
    /** The pace, heart-rate and trust-zone chart (Story 3.3). */
    chart: {
      title: 'Темп, пульс і де позиція була виміряна',
      /** The chart's text alternative: what it shows, since the lines themselves are a picture. */
      alt: 'Графік темпу й пульсу за часом, під ним смуга зон довіри',
      paceRepaired: 'Темп виправлений',
      paceOriginal: 'Темп оригіналу',
      speedRepaired: 'Швидкість виправлена',
      speedOriginal: 'Швидкість оригіналу',
      heartRate: 'Пульс',
      heartRateUnit: 'уд/хв',
      zones: 'Зони довіри',
      measured: 'Позицію виміряв годинник',
      estimated: 'Позицію розраховано за еталонним треком',
      /** The switch between the plot and the same rows as a table (Story 3.4). */
      showTable: 'Таблиця',
      tableCaption: 'Ті самі точки графіка таблицею',
      columnTime: 'Час',
      columnDistance: 'Дистанція',
      columnPace: 'Темп',
      columnSpeed: 'Швидкість',
      /** A cell with nothing to say: the watch recorded no value there. */
      noValue: '—',
    },
    map: {
      /** The map's own accessible name, with the two keys a keyboard user needs. */
      label: 'Карта маршруту. Стрілки пересувають карту, плюс і мінус змінюють масштаб.',
      layers: 'Шари карти',
      repaired: 'Виправлений трек',
      original: 'Оригінал',
      start: 'Старт',
      finish: 'Фініш',
      /** The last place the position was measured; after it the track is calculated (AD-20). */
      measuredUntil: 'Далі позицію розраховано',
      /** The legend of the amber stretches of the repaired line (Story 3.4). */
      estimatedStretch: 'Розрахована ділянка',
      zoomIn: 'Збільшити масштаб',
      zoomOut: 'Зменшити масштаб',
      /** Drawing the missing stretch on the map (Story 5.4). */
      draw: {
        begin: 'Домалювати ділянку',
        choose: 'Яку зламану ділянку домалювати',
        stretch: 'Ділянка',
        toolbar: 'Малювання ділянки',
        hint: 'Клікни на карті, щоб поставити точку, або наведи центр карти на потрібне місце й натисни Enter. Стрілки пересувають карту, Backspace прибирає останню точку, Ctrl+Z скасовує, Ctrl+Shift+Z повертає. Лінія піде від початку зламаної ділянки через твої точки.',
        startEnd: 'Початок зламаної ділянки',
        finishEnd: 'Кінець зламаної ділянки',
        points: 'Точок:',
        undo: 'Скасувати',
        redo: 'Повернути',
        removeLast: 'Прибрати останню',
        clear: 'Очистити все',
        confirm: 'Перемалювати по цих точках',
        confirming: 'Перемальовую…',
        cancel: 'Закрити малювання',
        failed: 'Не вдалося перемалювати. Нічого не втрачено, спробуй ще раз.',
      },
      /**
       * The basemap's credit, as OpenStreetMap asks for it. Markup because Leaflet writes an
       * attribution with innerHTML; the link opens apart and sends no referrer.
       */
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">' +
        'Учасники OpenStreetMap</a>',
    },
  },

  /** What a failure reads as, and the attempt beside it. Shared by the zones and the repair. */
  errors,

  /** The units `format.ts` writes a number in. */
  units,

  /** Keyed by the code the API returned (AD-18). Equal to the core's registry by test. */
  codes: codeTexts,
} as const;
