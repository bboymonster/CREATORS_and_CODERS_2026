import { scenarios, points, official } from './content.js';

const main = document.querySelector('main');
const page = location.pathname.slice(1);
const params = new URLSearchParams(location.search);
document.body.dataset.page = page || 'home';
document.querySelector(`[data-nav="${['inside','plan','hub'].includes(page) ? page : 'home'}"]`)?.setAttribute('aria-current', 'page');

const shapes = {
  spark: '<path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19"/>',
  people: '<circle cx="8" cy="8" r="3"/><path d="M2 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 5 5v1"/>',
  leaf: '<path d="M4 20c5-6 9-9 15-14m-14 8C4 7 11 3 21 3c0 10-4 16-12 15"/>',
  blocks: '<rect x="3" y="3" width="8" height="8"/><path d="M13 20h9l-4.5-8-4.5 8Z"/><circle cx="7" cy="17" r="3"/><path d="M15 6h5m-2.5-2.5v5"/>',
  case: '<rect x="3" y="7" width="18" height="13" rx="1"/><path d="M9 7V4h6v3M3 13h18m-9-2v4"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  pin: '<path d="M19 9c0 5-7 10-7 10S5 14 5 9a7 7 0 1 1 14 0Z"/><circle cx="12" cy="9" r="2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  door: '<path d="M3 21h18M6 21V3h12v18m-5-8h2M8 21V5l6 2v14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M7 3v5m10-5v5M3 10h18m-13 5h3m3 0h3"/>',
  check: '<path d="m4 12 5 5 11-11"/>',
  chart: '<path d="M3 20h18M6 16v-4m6 4V8m6 8V4"/>',
  import: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6"/>',
  refresh: '<path d="M4 10a8 8 0 1 1 2 8m-2-8V4m0 6h6"/>',
  qr: '<path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h4v4h3v3m-7 0v-3m7-4v1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
};

export function icon(name, size = 24) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shapes[name] || shapes.spark}</svg>`;
}
export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
export const prettyDay = (day) => new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day));

export async function api(path, data) {
  let response;
  try {
    response = await fetch(path, data === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
  } catch {
    throw new Error('Связь прервалась. Проверьте подключение и повторите.');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || 'Не удалось выполнить действие.'), { status: response.status });
  return payload;
}

function showWelcome() {
  if (location.hash || typeof HTMLDialogElement === 'undefined' || typeof HTMLDialogElement.prototype.showModal !== 'function') return;

  const marker = 'ges2_welcome_seen=1';
  const hasSeenWelcome = () => document.cookie.split(';').some(cookie => cookie.trim() === marker);
  try {
    if (hasSeenWelcome()) return;
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${marker}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    if (!hasSeenWelcome()) return;
  } catch {
    return;
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches) return;

  const welcome = document.createElement('dialog');
  welcome.className = 'welcome';
  welcome.setAttribute('aria-label', 'Вступление «Повод зайти»');
  welcome.innerHTML = `
    <div class="welcome-panel welcome-panel-left" aria-hidden="true"></div>
    <div class="welcome-panel welcome-panel-right" aria-hidden="true"></div>
    <div class="welcome-lockup" aria-hidden="true">
      <div class="welcome-mark">${icon('spark', 32)}</div>
      <p class="welcome-title">Повод<br>зайти.</p>
    </div>
    <form method="dialog" class="welcome-controls"><button autofocus>Пропустить</button></form>`;

  const close = () => welcome.close();
  welcome.querySelector('.welcome-panel').addEventListener('animationend', close, { once: true });
  motion.addEventListener('change', close);
  const timeout = setTimeout(close, 2300);
  welcome.addEventListener('close', () => {
    clearTimeout(timeout);
    motion.removeEventListener('change', close);
    welcome.remove();
  }, { once: true });

  document.body.append(welcome);
  welcome.showModal();
}

function home() {
  main.innerHTML = `<div class="shell">
    <section class="hero" aria-labelledby="home-title">
      <div class="hero-copy">
        <p class="eyebrow"><span class="lime-dot"></span> ДОМ КУЛЬТУРЫ «ГЭС-2»</p>
        <h1 id="home-title">Повод<br>зайти<span>.</span></h1>
        <p class="hero-description">На выставку, на встречу или просто так. У каждого свой повод провести время в «ГЭС-2».</p>
        <a class="button primary" href="#choose">Выбрать свой повод ${icon('spark', 17)}</a>
      </div>
      <figure class="hero-media">
        <img src="/assets/prospect.webp" width="1600" height="2133" fetchpriority="high" alt="Светлый Проспект «ГЭС-2» под стеклянной крышей">
        <span class="photo-cross" aria-hidden="true">${icon('spark', 40)}</span>
        <figcaption><span>ВНУТРИ «ГЭС-2»</span><a href="https://unsplash.com/photos/a-group-of-people-standing-inside-of-a-building-aEIhwPn0DZY" target="_blank" rel="noopener">Фото Владимира Федотова</a></figcaption>
      </figure>
    </section>
    <div class="visit-strip" aria-label="Посещение"><a href="${official}/how-to-find-us" target="_blank" rel="noopener">${icon('pin', 19)} Болотная набережная, 15</a><span>${icon('clock', 19)} <span>Ежедневно, <span class="hours">11:00–22:00</span></span></span><a href="${official}/rules" target="_blank" rel="noopener">Правила посещения</a></div>
    <section class="scenarios" id="choose" aria-labelledby="choose-title">
      <div class="section-title"><h2 id="choose-title">Где вы сейчас?</h2><p>Отметьте, зачем пришли, или соберите маршрут для будущего визита.</p></div>
      <div class="entry-grid">
        <a class="entry-card entry-visit" href="/inside">
          <span class="entry-icon">${icon('door', 34)}</span>
          <div><h3>Я уже здесь</h3><p>Расскажите, что привело вас сегодня.</p></div>
        </a>
        <a class="entry-card entry-plan" href="/plan">
          <span class="entry-icon">${icon('calendar', 32)}</span>
          <div><h3>Планирую визит</h3><p>Выберите повод и получите маршрут.</p></div>
        </a>
      </div>
    </section>
    <div class="access-row"><span>С 1 декабря вход свободный. На отдельные события нужны билет или регистрация.</span><a href="${official}/accessibility" target="_blank" rel="noopener">Доступность</a></div>
  </div>`;
  showWelcome();
}

function formatCalendar(plan) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const day = plan.planDay.replaceAll('-', '');
  const end = new Date(`${plan.planDay}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  const next = end.toISOString().slice(0, 10).replaceAll('-', '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Povod Zayti//GES2//RU', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:ges2-${day}-${plan.scenario}@povod-zayti.local`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${next}`,
    `SUMMARY:ГЭС-2 — ${scenarios[plan.scenario].title}`, 'LOCATION:Болотная набережная\\, 15\\, Москва',
    `URL:${official}${scenarios[plan.scenario].link}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

export function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function photoSide(planning) {
  return `<aside class="flow-aside" aria-label="Дом культуры «ГЭС-2»"><figure><img src="/assets/prospect.webp" alt="Перекрытия и галереи Проспекта «ГЭС-2»" width="1600" height="2133"><span aria-hidden="true">${icon(planning ? 'calendar' : 'spark', 42)}</span></figure><div>${icon('pin', 21)} <a href="${official}/how-to-find-us" target="_blank" rel="noopener">Болотная набережная, 15</a></div></aside>`;
}

function flow(planning) {
  document.title = `${planning ? 'Планирую визит' : 'Я уже здесь'} · Повод зайти`;
  const kind = planning ? 'plan' : 'visit';
  const title = planning ? 'Зачем хотите зайти?' : 'Что привело вас сегодня?';
  const description = planning ? 'Выберите, как хотите провести время, и сохраните маршрут.' : 'Выберите главный повод. Ваш ответ поможет нам лучше понять, как гости проводят время в Доме культуры.';
  main.innerHTML = `<div class="shell flow-grid">
    <section class="flow-content" aria-labelledby="flow-title">
      <a class="back-link" href="/#choose">Все сценарии</a>
      <p class="eyebrow"><span class="lime-dot"></span> <span id="flow-channel">${planning ? 'ПЛАНИРУЮ ВИЗИТ' : 'УЖЕ В «ГЭС-2»'}</span></p>
      <h1 id="flow-title">${title}</h1><p class="flow-intro">${description}</p>
      <div id="flow-feedback" class="feedback" role="status"></div>
      <form id="flow-form">
        <fieldset class="choice-set"><legend class="sr-only">Главный повод</legend>
          ${Object.entries(scenarios).map(([key, item]) => `<label class="choice"><input required type="radio" name="scenario" value="${key}"><span class="choice-face"><i aria-hidden="true">${icon(item.icon, 25)}</i><span><b>${item.label}</b><small>${item.detail}</small></span><i class="radio-mark" aria-hidden="true"></i></span></label>`).join('')}
        </fieldset>
        ${planning ? '<label class="date-field"><span>Когда хотите прийти? <small>По желанию</small></span><input type="date" name="planDay"></label>' : ''}
        <details class="consent"><summary>Получать подборки по интересам</summary><div><label for="email">Email</label><input id="email" name="email" type="email" maxlength="254" autocomplete="email" placeholder="name@example.com"><label class="check-field"><input name="consent" type="checkbox"> <span>Я согласен(на) сохранить email и выбранный повод для тематических сообщений.</span></label></div></details>
        <div class="form-actions"><button class="button primary" type="submit">${planning ? 'Сохранить маршрут' : 'Отправить ответ'} ${icon('check', 21)}</button><button class="plain-link" type="button" data-privacy>Как используются данные</button></div>
        <p class="feedback error" id="form-error" role="alert"></p>
      </form>
      <section id="flow-result" class="flow-result" hidden tabindex="-1"></section>
    </section>${photoSide(planning)}
  </div>`;
  const form = document.querySelector('#flow-form');
  const result = document.querySelector('#flow-result');
  const heading = document.querySelector('#flow-title');
  const intro = document.querySelector('.flow-intro');
  const error = document.querySelector('#form-error');
  const email = form.elements.email;
  const consent = form.elements.consent;
  const consentPanel = form.querySelector('details');
  const status = document.querySelector('#flow-feedback');

  function showResult(plan, focus, includedEmail = false) {
    const item = scenarios[plan.scenario];
    form.hidden = true;
    result.hidden = false;
    heading.textContent = planning ? 'Ваш маршрут' : 'Спасибо за ответ';
    intro.textContent = planning ? 'Маршрут сохранён в этом браузере.' : 'Ваш повод добавлен в статистику визитов.';
    result.innerHTML = `<div class="result-card"><div class="result-label">${icon(item.icon, 24)} ${item.label}</div><h2>${item.title}</h2><p>${item.text}</p>
      ${plan.planDay ? `<p class="result-day">${icon('calendar', 19)} ${prettyDay(plan.planDay)}</p>` : ''}
      <div class="form-actions"><a class="button primary" href="${official}${item.link}" target="_blank" rel="noopener">${item.linkLabel}</a>
      ${plan.planDay ? '<button class="button secondary" type="button" id="ics">Добавить в календарь</button>' : ''}</div></div>
      ${includedEmail ? '<p class="feedback">Email и согласие сохранены.</p>' : ''}
      <button class="plain-link change-answer" type="button" id="change-answer">${planning ? 'Изменить маршрут' : 'Изменить ответ'}</button>`;
    document.querySelector('#ics')?.addEventListener('click', () => download('ges2-vizit.ics', formatCalendar(plan), 'text/calendar;charset=utf-8'));
    document.querySelector('#change-answer').addEventListener('click', () => {
      form.hidden = false;
      result.hidden = true;
      heading.textContent = title;
      intro.textContent = description;
      form.querySelector('input:checked')?.focus();
    });
    if (focus) result.focus();
  }

  api(`/api/guest${location.search}`).then(meta => {
    if (meta.point) document.querySelector('#flow-channel').textContent = `В «ГЭС-2» · ${points[meta.point].toUpperCase()}`;
    if (planning) {
      const date = form.elements.planDay;
      date.min = meta.today;
      const max = new Date(`${meta.today}T00:00:00Z`);
      max.setUTCDate(max.getUTCDate() + 365);
      date.max = max.toISOString().slice(0, 10);
      if (meta.plan && !form.elements.scenario.value && !form.querySelector(':focus-within') && result.hidden) {
        form.elements.scenario.value = meta.plan.scenario;
        date.value = meta.plan.planDay >= meta.today ? meta.plan.planDay : '';
        showResult(meta.plan, false);
      }
    }
  }).catch(ex => { status.textContent = ex.message; });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    error.textContent = '';
    status.textContent = '';
    if (consentPanel.open && (email.value.trim() || consent.checked) && !(email.value.trim() && consent.checked)) {
      error.textContent = 'Для подборок заполните email и подтвердите согласие. Чтобы пропустить этот шаг, сверните раздел.';
      (email.value.trim() ? consent : email).focus();
      return;
    }
    button.disabled = true;
    const label = button.innerHTML;
    button.textContent = 'Сохраняем…';
    try {
      const includeEmail = consentPanel.open && consent.checked && !!email.value.trim();
      const response = await api('/api/respond', {
        kind, scenario: form.elements.scenario.value, planDay: planning ? form.elements.planDay.value : null,
        point: params.get('point'), sig: params.get('sig'), email: includeEmail ? email.value : null, consent: includeEmail,
      });
      showResult(response, true, includeEmail);
    } catch (ex) {
      error.textContent = ex.message;
    } finally {
      button.innerHTML = label;
      button.disabled = false;
    }
  });
  consentPanel.addEventListener('toggle', () => { email.disabled = consent.disabled = !consentPanel.open; });
  email.disabled = consent.disabled = true;
}

const privacy = document.querySelector('#privacy');
document.addEventListener('click', event => {
  if (!event.target.closest('[data-privacy]')) return;
  document.querySelector('#privacy-status').textContent = '';
  privacy.showModal();
});
document.querySelector('#forget').addEventListener('click', async event => {
  const button = event.currentTarget;
  const info = document.querySelector('#privacy-status');
  button.disabled = true;
  try {
    const result = await api('/api/forget', {});
    info.textContent = result.responses || result.contacts ? 'Ответы и согласие удалены.' : 'В этом браузере нет сохранённых ответов или согласий.';
    if (result.responses && !document.querySelector('#flow-result')?.hidden && ['plan', 'inside'].includes(page)) flow(page === 'plan');
  } catch (ex) {
    info.textContent = ex.message;
  } finally { button.disabled = false; }
});

if (page === 'hub') {
  const { hub } = await import('./hub.js');
  hub(main, { api, icon, escape, prettyDay, download });
} else if (page === 'inside' || page === 'plan') flow(page === 'plan');
else home();
