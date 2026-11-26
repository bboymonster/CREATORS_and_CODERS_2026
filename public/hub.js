import { scenarios, points, intakeSources } from './content.js';

const number = new Intl.NumberFormat('ru');
const percent = new Intl.NumberFormat('ru', { style: 'percent', maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat('ru', { maximumFractionDigits: 3 });
const dateTick = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const n = value => value == null ? '—' : number.format(value);
const pc = value => value == null ? '—' : percent.format(value);

export function hub(main, { api, icon, escape, prettyDay, download }) {
  document.title = 'Аналитический хаб · Повод зайти';
  const query = new URLSearchParams(location.search);
  let mode = query.get('mode') === 'live' ? 'live' : 'demo';
  let days = [7,14,30].includes(Number(query.get('days'))) ? Number(query.get('days')) : 14;
  let tab = ['overview', 'sources', 'method'].includes(query.get('tab')) ? query.get('tab') : 'overview';
  let kind = 'visits';
  let data;
  let currentRequest = 0;

  main.innerHTML = `<div class="shell hub-shell">
    <div class="hub-heading"><div><p class="eyebrow"><span class="lime-dot"></span> ПОВОД ЗАЙТИ / АНАЛИТИКА</p><h1>Пульс визитов.</h1><p>Посещаемость и сценарии гостей Дома культуры «ГЭС-2».</p></div>
    <div class="hub-tools"><label class="sr-only" for="mode">Набор данных</label><select id="mode"><option value="demo">Учебные данные</option><option value="live">Рабочие данные</option></select><button class="icon-button refresh" aria-label="Обновить аналитику" title="Обновить аналитику" data-act="refresh">${icon('refresh', 21)}</button></div></div>
    <div class="hub-toolbar"><nav class="hub-tabs" aria-label="Разделы аналитики"><button data-tab="overview">Обзор</button><button data-tab="sources">Источники</button><button data-tab="method">Методика</button></nav><div class="period"><label for="days">Период</label><select id="days"><option value="7">7 дней</option><option value="14">14 дней</option><option value="30">30 дней</option></select></div></div>
    <div id="hub-notice" class="hub-notice" role="status"></div>
    <section id="hub-content" aria-label="Аналитика" tabindex="-1"></section>
  </div>
  <dialog id="hub-dialog" class="dialog" aria-labelledby="hub-dialog-title"><div class="dialog-top"><h2 id="hub-dialog-title"></h2><form method="dialog"><button class="icon-button" aria-label="Закрыть">×</button></form></div><div id="hub-dialog-body"></div></dialog>`;

  const modeSelect = document.querySelector('#mode');
  const daySelect = document.querySelector('#days');
  const content = document.querySelector('#hub-content');
  const notice = document.querySelector('#hub-notice');
  const dialog = document.querySelector('#hub-dialog');
  const dialogBody = document.querySelector('#hub-dialog-body');

  function sync() {
    modeSelect.value = mode;
    daySelect.value = days;
    for (const button of main.querySelectorAll('[data-tab]')) button.setAttribute('aria-current', button.dataset.tab === tab ? 'page' : 'false');
    history.replaceState(null, '', `/hub?mode=${mode}&days=${days}&tab=${tab}`);
  }

  function kpi(label, value, note, theme = '') {
    return `<article class="kpi ${theme}"><h2>${label}</h2><strong>${value}</strong><p>${note}</p></article>`;
  }

  function chart(rows) {
    if (!rows.some(row => row.raw !== null)) return '<p class="empty">Когда поступят данные счётчика, здесь появится динамика входов. Загрузить CSV можно в разделе «Источники».</p>';
    const calibrated = rows.some(row => row.estimate !== null);
    const max = Math.max(1, ...rows.map(row => row.estimate ?? row.raw ?? 0), ...rows.map(row => row.raw ?? 0));
    const ceiling = Math.ceil(max / 100) * 100;
    const width = 654, height = 225, left = 45, right = 15, top = 14, bottom = 33;
    const x = index => left + index * (width - left - right) / (rows.length - 1);
    const y = value => top + (height - top - bottom) * (1 - value / ceiling);
    function path(key) {
      let previous = false;
      return rows.map((row, i) => {
        const value = row[key];
        const command = value == null ? '' : `${previous ? 'L' : 'M'}${x(i).toFixed(2)} ${y(value).toFixed(2)}`;
        previous = value != null;
        return command;
      }).join(' ');
    }
    const levels = [0, 0.25, 0.5, 0.75, 1].map(level => {
      const value = level * ceiling;
      return `<line x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}" class="chart-grid"/><text x="${left - 9}" y="${y(value) + 4}" text-anchor="end">${n(value)}</text>`;
    }).join('');
    const dots = rows.map((row, i) => {
      const value = row.estimate ?? row.raw;
      return value === null ? '' : `<circle cx="${x(i)}" cy="${y(value)}" r="3.4" class="chart-dot"><title>${prettyDay(row.day)} · ${n(value)}</title></circle>`;
    }).join('');
    const labels = rows.map((row, i) => (i % Math.ceil(rows.length / 6) === 0 || i === rows.length - 1) && !(i === rows.length - 2 && i % Math.ceil(rows.length / 6) === 0)
      ? `<text x="${x(i)}" y="${height - 9}" text-anchor="${i === rows.length - 1 ? 'end' : 'middle'}">${dateTick.format(new Date(row.day))}</text>` : '').join('');
    return `<div class="chart-legend"><span><b></b>${calibrated ? 'Оценка входов' : 'Входы по счётчику'}</span>${calibrated ? '<span class="raw-legend"><b></b>Показания счётчика</span>' : ''}</div>
      <svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="График входов по дням. Все значения доступны в таблице под графиком.">${levels}${labels}
      <path d="${path('raw')}" class="${calibrated ? 'raw-path' : 'main-path'}"/>${calibrated ? `<path d="${path('estimate')}" class="main-path"/>` : ''}${dots}</svg>
      <details class="data-table"><summary>Данные по дням</summary><div class="table-overflow"><table><thead><tr><th>Дата</th><th>Счётчик</th><th>Оценка</th><th>QR</th><th>Билеты</th></tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${prettyDay(row.day)}</th><td>${n(row.raw)}</td><td>${n(row.estimate)}</td><td>${n(row.qr)}</td><td>${n(row.tickets)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }

  function segmentPanel() {
    const active = data[kind];
    return `<section class="panel segment-panel"><div class="panel-title"><h2>${kind === 'visits' ? 'Зачем приходят' : 'Зачем планируют прийти'}</h2><div class="pill-group" aria-label="Вид ответов"><button data-kind="visits" aria-pressed="${kind === 'visits'}">Визиты</button><button data-kind="plans" aria-pressed="${kind === 'plans'}">Планы</button></div></div>
      <p class="subline">${n(active.total)} ${kind === 'visits' ? 'отметок визита' : 'сохранённых планов'} за период</p>
      ${active.total ? `<ol class="segments">${active.entries.map(row => { const ratio = row.count / active.total; return `<li><div><span>${row.label}</span><b>${pc(ratio)}</b></div><span class="segment-track"><i style="--fill:${ratio * 100}%;--bar:${row.color}"></i></span><small>${n(row.count)} из ${n(active.total)}</small></li>`; }).join('')}</ol>` : '<p class="empty">В выбранном периоде пока нет ответов.</p>'}</section>`;
  }

  function overview() {
    const top = data.visits.entries[0];
    const known = data.visits.total > 0;
    const topText = known ? `${top.label} · ${n(top.count)} из ${n(data.visits.total)} отметок (${pc(top.count / data.visits.total)}).` : 'Отметки гостей появятся после сохранения ответов.';
    const action = known ? top.campaign : 'Подборка появится, когда будет известен ведущий сценарий.';
    const covered = `${data.coveredDays} из ${data.series.length} дней`;
    return `<div class="kpi-grid">
      ${kpi(data.estimate === null ? 'Входы по счётчику' : 'Оценка входов', n(data.estimate ?? data.raw), data.raw === null ? 'Нет показаний за период' : `${covered} · ${data.estimate === null ? 'без поправки' : 'с поправкой по обходам'}`, 'accent-kpi')}
      ${kpi('Уникальные браузеры', n(data.unique), 'Среди оставивших отметку визита')}
      ${kpi('Досуговые визиты', pc(data.visits.share), `${n(data.visits.leisure)} из ${n(data.visits.classified)} ответов с известной целью`)}
      ${kpi('Отклик на QR', pc(data.coverage), data.coverage === null ? 'Нужна оценка входов' : `${n(data.comparableQr)} отметок в дни работы счётчика`)}
    </div>
    <div class="insight-grid"><section class="panel chart-panel"><div class="panel-title"><h2>Динамика входов</h2><span>${prettyDay(data.start)} – ${prettyDay(data.end)}</span></div>${chart(data.series)}</section>${segmentPanel()}</div>
    <section class="marketing panel"><div><p class="eyebrow">ВЫВОД ЗА ПЕРИОД</p><h2>${known ? 'Что предложить гостям' : 'Первые ответы гостей'}</h2><p>${topText}</p><p><b>${action}</b></p></div><div class="marketing-ops"><div><strong>${n(data.linked)}</strong><span>браузеров сохранили план и позже отметились по QR</span></div><div><strong>${n(data.contacts)}</strong><span>действующих согласий на подборки за период</span></div>${data.contacts ? '<button class="button secondary" data-act="export">Выгрузить для CRM</button>' : ''}</div></section>`;
  }

  function sources() {
    const sourceRows = [
      ['QR и самоотметки', `${n(data.qr)} QR · ${n(data.visits.total - data.qr)} без QR`, 'Ответы гостей с привязкой к браузеру и дню.', 'qr', 'qr'],
      ['Планировщик', `${n(data.plans.total)} планов`, 'Намерения с сайта. Появляются после сохранения маршрута.', 'calendar', ''],
      ['Счётчик входов', data.raw == null ? 'Ожидает данных' : `${n(data.raw)} входов · ${data.coveredDays} дн.`, 'Итог на календарный день по всем входам.', 'chart', 'sensor'],
      ['Контрольный обход', `${n(data.sample.count)} проб`, data.sample.count ? `${n(data.sample.manual)} вручную · ${n(data.sample.sensor)} по датчику${data.sample.children == null ? '' : ` · ${n(data.sample.children)} детей`}.` : 'Парные подсчёты датчика и наблюдателя за один интервал.', 'people', 'calibration'],
      ['Билетные сканирования', `${n(data.tickets)} сканирований`, 'Факты прохода на отдельные события.', 'check', 'tickets'],
    ];
    return `<section class="panel sources-panel"><div class="panel-title"><h2>Каналы сбора</h2><span>${mode === 'demo' ? 'Учебный набор' : 'Рабочий набор'}</span></div><div class="source-list">
    ${sourceRows.map(([label, count, tip, symbol, action]) => `<article><span class="source-icon">${icon(symbol, 23)}</span><div><h3>${label}</h3><p>${tip}</p></div><strong>${count}</strong>${mode === 'live' && action ? `<button class="button secondary compact" data-act="${action === 'qr' ? 'qr' : 'import'}" data-source="${action}">${action === 'qr' ? 'QR для печати' : 'Импорт CSV'}</button>` : ''}</article>`).join('')}
    </div>${data.pointCounts.length ? `<div class="point-line">${data.pointCounts.map(item => `<span><b>${points[item.point]}</b> ${n(item.count)} QR</span>`).join('')}</div>` : ''}
    ${mode === 'demo' ? '<button class="button primary" data-act="live">Открыть рабочий набор</button>' : '<div class="source-actions"><button class="button secondary" data-act="api">Подключить по API</button><button class="plain-link" data-act="logout">Выйти из рабочего хаба</button></div>'}</section>`;
  }

  function method() {
    return `<div class="method-grid">
    <section class="panel"><p class="eyebrow">ПОСЕЩАЕМОСТЬ</p><h2>Как считаем входы</h2><p>Сумма показаний счётчика за полученные дни. Поправка равна ручному подсчёту, делённому на показания датчика за те же контрольные интервалы. Она учитывает и пропуски детей, если они вошли в ручной подсчёт.</p><p>Дневная оценка равна показанию датчика, умноженному на поправку и округлённому до целого. Пустой день означает, что показание за него отсутствует.</p>${data.sample.factor == null ? '<p class="method-stat">Поправка появится после парного подсчёта.</p>' : `<p class="method-stat">Поправка ×${decimal.format(data.sample.factor)} · ${n(data.sample.count)} контрольных проб</p>`}</section>
    <section class="panel"><p class="eyebrow">ОХВАТ</p><h2>Что измеряет отметка</h2><p>Один браузер даёт одну отметку визита в день. Уникальные браузеры считаются за весь выбранный период. Чтобы оценить число людей во всём потоке, нужно отдельно измерить частоту повторных визитов на случайной выборке.</p><p>Отклик на QR равен числу отметок по кодам, делённому на оценку входов за те же дни. Это индикатор отклика. Один код может быть передан другому человеку.</p></section>
    <section class="panel"><p class="eyebrow">СЦЕНАРИИ</p><h2>Как считаем досуг</h2><p>Досуг объединяет искусство, встречи с друзьями, прогулку и время с детьми. Делим на все ответы с определённой целью. «Другой повод» учитывается в распределении причин, но исключается из знаменателя этой доли.</p><p>Отвечают добровольно, поэтому распределение характеризует ответивших. Планы с сайта и отметки в здании анализируются отдельно.</p></section>
    <section class="panel"><p class="eyebrow">СВЯЗЬ КАНАЛОВ</p><h2>Что происходит с данными</h2><p>QR и сайт передают ответы в SQLite сразу. Счётчик и ручной подсчёт передают агрегаты, билетная система — идентификаторы сканирований. Эти потоки объединяются по московскому дню. Билеты не прибавляются к входам.</p><p>План связан с более поздней отметкой по QR только в том же браузере. Для CRM используется последний явно согласованный сегмент каждого адреса.</p></section></div>`;
  }

  function render() {
    if (!data) return;
    notice.innerHTML = `<span class="data-indicator ${mode === 'live' ? 'live' : ''}"></span>${mode === 'demo' ? 'Учебный набор · смоделированные наблюдения' : 'Рабочий набор · принятые наблюдения'}<span class="notice-period">${prettyDay(data.start)} – ${prettyDay(data.end)}</span>`;
    content.innerHTML = tab === 'overview' ? overview() : tab === 'sources' ? sources() : method();
  }

  function openDialog(title, markup) {
    document.querySelector('#hub-dialog-title').textContent = title;
    dialogBody.innerHTML = markup;
    if (!dialog.open) dialog.showModal();
  }

  function login() {
    openDialog('Рабочий хаб', '<p>Введите ключ рабочего хаба из вывода сервера.</p><form id="login-form"><label for="admin-key">Ключ доступа</label><input required name="key" id="admin-key" type="password" autocomplete="current-password"><p class="feedback error" role="alert"></p><button class="button primary">Войти</button></form>');
    dialogBody.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await api('/api/session', { key: form.elements.key.value });
        dialog.close();
        mode = 'live';
        await load();
      } catch (error) { form.querySelector('.feedback').textContent = error.message; }
      finally { button.disabled = false; }
    });
  }

  async function load({ passive = false } = {}) {
    const id = ++currentRequest;
    sync();
    if (!passive) {
      data = undefined;
      content.setAttribute('aria-busy', 'true');
      notice.textContent = 'Обновляем данные…';
      content.innerHTML = '';
    }
    try {
      const updated = await api(`/api/analytics?mode=${mode}&days=${days}`);
      if (id !== currentRequest) return;
      if (!passive || JSON.stringify(updated) !== JSON.stringify(data)) { data = updated; render(); }
    } catch (error) {
      if (id !== currentRequest) return;
      if (error.status === 401 && mode === 'live') {
        mode = 'demo';
        await load();
        login();
      } else {
        notice.textContent = error.message;
        if (!passive) content.innerHTML = '<p class="empty">Данные не загрузились. <button class="plain-link" data-act="refresh">Повторить</button></p>';
      }
    } finally { if (id === currentRequest) content.removeAttribute('aria-busy'); }
  }

  function imports(source) {
    const model = intakeSources[source];
    openDialog(model.label, `<p>Загрузите CSV в UTF-8. Первая строка — <code>${model.columns}</code>.</p><p class="example-row"><code>${model.example.join(',')}</code></p>
      <button type="button" class="plain-link" data-act="template" data-source="${source}">Скачать шаблон CSV</button>
      <form id="csv-form"><label for="csv-file">Файл CSV</label><input id="csv-file" name="csv" type="file" accept=".csv,text/csv" required><p class="feedback" role="status"></p><button class="button primary">Загрузить CSV</button></form>`);
    dialogBody.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const status = form.querySelector('.feedback');
      const button = form.querySelector('button');
      button.disabled = true;
      status.textContent = 'Читаем файл…';
      status.classList.remove('error');
      try {
        const file = form.elements.csv.files[0];
        if (file.size > 900_000) throw new Error('Файл больше 900 КБ. Разделите его на части.');
        const result = await api(`/api/ingest/${source}`, { csv: await file.text() });
        status.textContent = `Добавлено или обновлено: ${result.changed}. Без изменений: ${result.unchanged}.`;
        await load();
      } catch (error) {
        status.classList.add('error');
        status.textContent = error.message;
      } finally { button.disabled = false; }
    });
  }

  function qrDialog() {
    openDialog('QR для пространства', `<label for="qr-point">Точка размещения</label><select id="qr-point">${Object.entries(points).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select><div id="qr-preview"></div>`);
    const picker = dialogBody.querySelector('#qr-point');
    const preview = dialogBody.querySelector('#qr-preview');
    async function update() {
      const point = picker.value;
      preview.textContent = 'Готовим QR…';
      try {
        const result = await api(`/api/qr?point=${point}`);
        if (picker.value !== point) return;
        preview.innerHTML = `<img class="qr-image" src="/api/qr.svg?point=${point}" width="220" height="220" alt="QR анкеты: ${points[point]}"><a class="qr-url" href="${escape(result.href)}" target="_blank" rel="noopener">${escape(result.href)}</a>${/localhost|127\.0\.0\.1/.test(new URL(result.href).hostname) ? '<p>Этот адрес открывается на компьютере, где запущен сервер. Для телефона запустите сервер в локальной сети и откройте хаб по сетевому адресу.</p>' : ''}<a class="button primary" href="/api/qr.svg?point=${point}&download">Скачать QR</a>`;
      } catch (error) { preview.textContent = error.message; }
    }
    picker.addEventListener('change', update);
    update();
  }

  function exportDialog() {
    openDialog('Выгрузка для CRM', `<p>${mode === 'demo' ? 'В учебном файле используются вымышленные адреса. ' : ''}В CSV попадут контакты с согласием на подборки за текущий период.</p><label for="crm-segment">Сценарий</label><select id="crm-segment"><option value="">Все сценарии</option>${Object.entries(scenarios).map(([key, scenario]) => `<option value="${key}">${scenario.label}</option>`).join('')}</select><div class="dialog-actions"><a id="crm-download" class="button primary">Скачать CSV</a></div>`);
    const select = dialogBody.querySelector('select');
    const link = dialogBody.querySelector('a');
    const update = () => { link.href = `/api/export?mode=${mode}&days=${days}&scenario=${select.value}`; };
    select.addEventListener('change', update);
    update();
  }

  function connection() {
    openDialog('Автоматический приём', `<p>Отправляйте JSON в соответствующий endpoint с заголовками <code>Authorization: Bearer &lt;ключ источников&gt;</code> и <code>Content-Type: application/json</code>. Ключ выводится в консоли при запуске.</p>
      ${Object.entries(intakeSources).map(([key, source]) => `<details class="api-doc"><summary>${source.label}</summary><code>POST /api/ingest/${key}</code><pre>${escape(JSON.stringify({ records: [source.json] }, null, 2))}</pre></details>`).join('')}`);
  }

  const actions = {
    refresh: () => load(), live: () => { mode = 'live'; load(); }, qr: qrDialog, export: exportDialog, api: connection,
    import: button => imports(button.dataset.source),
    template: button => download(`ges2-${button.dataset.source}.csv`, `\uFEFF${intakeSources[button.dataset.source].columns}\r\n`, 'text/csv;charset=utf-8'),
    logout: async () => { await api('/api/session', { key: null }); mode = 'demo'; await load(); },
  };

  modeSelect.addEventListener('change', () => { mode = modeSelect.value; load(); });
  daySelect.addEventListener('change', () => { days = Number(daySelect.value); load(); });
  main.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.tab) {
      tab = button.dataset.tab;
      sync();
      render();
    }
    if (button.dataset.kind) {
      kind = button.dataset.kind;
      const segment = document.querySelector('.segment-panel');
      segment.outerHTML = segmentPanel();
      document.querySelector(`[data-kind="${kind}"]`).focus();
    }
    if (button.dataset.act) {
      try { await actions[button.dataset.act](button); }
      catch (error) { notice.textContent = error.message; }
    }
  });
  load();
  setInterval(() => {
    if (mode === 'live' && tab === 'overview' && !document.hidden && !dialog.open && !document.querySelector('#privacy').open &&
      !content.contains(document.activeElement) && !content.querySelector('details[open]')) load({ passive: true });
  }, 12000);
}
