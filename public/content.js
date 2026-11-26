export const official = 'https://ges-2.org';

export const scenarios = {
  art: {
    label: 'Искусство и события', icon: 'spark', color: '#d9f741', leisure: true,
    detail: 'Выставки, кино, музыка', title: 'Начните с Проспекта',
    text: 'Осмотритесь на Проспекте, а затем выберите выставку, кинопоказ или медиаторский тур на удобный день.',
    link: '/calendar', linkLabel: 'Смотреть афишу', campaign: 'Подборка выставок и медиаторских туров',
  },
  friends: {
    label: 'Встреча с друзьями', icon: 'people', color: '#12a194', leisure: true,
    detail: 'Поговорить и побыть вместе', title: 'Встретьтесь на Проспекте',
    text: 'Договоритесь встретиться на Проспекте, где легко найти друг друга. Дальше можно посидеть в кафе или вместе прогуляться по Роще.',
    link: '/restaurant-and-cafe', linkLabel: 'Посмотреть кафе', campaign: 'Вечерняя афиша для компании',
  },
  walk: {
    label: 'Прогулка и отдых', icon: 'leaf', color: '#9bb6ee', leisure: true,
    detail: 'Пройтись, осмотреться', title: 'Пройдитесь по Роще',
    text: 'Загляните в Березовую рощу и поднимитесь к смотровой площадке. Внутри можно продолжить прогулку по Проспекту.',
    link: '/floor-plan', linkLabel: 'Открыть план здания', campaign: 'Самостоятельный маршрут по архитектуре',
  },
  family: {
    label: 'Время с детьми', icon: 'blocks', color: '#c2a8f1', leisure: true,
    detail: 'Поиграть и сделать что-то вместе', title: 'Попробуйте что-то в Ателье',
    text: 'В Ателье можно вместе поработать с бумагой, тканью, деревом или глиной. Посмотрите расписание и условия участия заранее.',
    link: '/atelier', linkLabel: 'Узнать об Ателье', campaign: 'Ближайшие семейные занятия в Ателье',
  },
  work: {
    label: 'Работа или деловая встреча', icon: 'case', color: '#df9974', leisure: false,
    detail: 'По делу или поработать', title: 'Назначьте встречу в кафе',
    text: 'Посмотрите часы работы кафе и выберите место для разговора. Для спокойного чтения загляните в библиотеку.',
    link: '/restaurant-and-cafe', linkLabel: 'Посмотреть кафе', campaign: 'Информация о кафе, библиотеке и часах работы',
  },
  other: {
    label: 'Другой повод', icon: 'dots', color: '#b8b6ad', leisure: null,
    detail: 'Пока без плана или по другой причине', title: 'Осмотритесь в своём темпе',
    text: 'Начните с Проспекта, затем загляните в библиотеку, на выставку или в Рощу. План здания поможет сориентироваться.',
    link: '/floor-plan', linkLabel: 'Открыть план здания', campaign: 'Обзор пространств Дома культуры',
  },
};

export const points = {
  prospect: 'Проспект',
  exit: 'Выход',
  info: 'Информационная стойка',
};

export const intakeSources = {
  sensor: { label: 'Счётчик входов', columns: 'date,count', example: ['YYYY-MM-DD', 142], json: { date: 'YYYY-MM-DD', count: 142 } },
  calibration: { label: 'Контрольный обход', columns: 'id,date,sensor,manual,children', example: ['sample-001', 'YYYY-MM-DD', 78, 90, 12], json: { id: 'sample-001', date: 'YYYY-MM-DD', sensor: 78, manual: 90, children: 12 } },
  tickets: { label: 'Сканирования билетов', columns: 'id,date', example: ['scan-001', 'YYYY-MM-DD'], json: { id: 'scan-001', date: 'YYYY-MM-DD' } },
};
