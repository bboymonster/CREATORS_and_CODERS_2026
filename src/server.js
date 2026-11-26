import { createServer } from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { createStore, isDay, sampleStore, shiftDay, today } from './store.js';
import { intakeSources, points, scenarios } from '../public/content.js';
import qrcode from './qrcode.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const folder = resolve(process.env.GES2_DATA_DIR || resolve(root, '.data'));
mkdirSync(folder, { recursive: true });
const secretPath = resolve(folder, 'secrets.json');
const random = (size = 24) => randomBytes(size).toString('hex');
let secrets;
try {
  secrets = JSON.parse(readFileSync(secretPath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  secrets = { admin: random(12), ingest: random(), signing: random(32) };
  try {
    writeFileSync(secretPath, JSON.stringify(secrets, null, 2), { flag: 'wx', mode: 0o600 });
  } catch (writeError) {
    if (writeError.code !== 'EEXIST') throw writeError;
    secrets = JSON.parse(readFileSync(secretPath, 'utf8'));
  }
}
const adminKey = process.env.GES2_ADMIN_KEY || secrets.admin;
const ingestKey = process.env.GES2_INGEST_KEY || secrets.ingest;
const explicitBase = process.env.GES2_PUBLIC_URL ? new URL(process.env.GES2_PUBLIC_URL).origin : '';
const store = createStore(resolve(folder, 'visits.sqlite'));
let demoDay = today();
let demo = sampleStore(demoDay);
const sessions = new Map();
const attempts = new Map();
const sessionTTL = 1000 * 60 * 60 * 8;
const maxBody = 1024 * 1024;
const pages = new Set(['/', '/inside', '/plan', '/hub']);
const assets = new Map([
  ['/app.js', 'text/javascript; charset=utf-8'], ['/hub.js', 'text/javascript; charset=utf-8'],
  ['/content.js', 'text/javascript; charset=utf-8'], ['/styles.css', 'text/css; charset=utf-8'],
  ['/assets/prospect.webp', 'image/webp'], ['/assets/manrope.ttf', 'font/ttf'], ['/assets/icon.svg', 'image/svg+xml'],
]);

class UserError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireValue(condition, message, status = 400) {
  if (!condition) throw new UserError(status, message);
}

function reply(res, status, type, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    ...headers,
  });
  res.end(data);
}

const json = (res, data, status = 200, headers) => reply(res, status, 'application/json; charset=utf-8', JSON.stringify(data), headers);

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= maxBody) chunks.push(chunk);
  }
  requireValue(size <= maxBody, 'Размер запроса превышает 1 МБ.', 413);
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    requireValue(value && typeof value === 'object' && !Array.isArray(value), 'Ожидается JSON-объект.');
    return value;
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError(400, 'Не удалось прочитать JSON.');
  }
}

function matches(left, right) {
  if (typeof left !== 'string' || left.length !== right.length) return false;
  const value = Buffer.from(left);
  const secret = Buffer.from(right);
  return value.length === secret.length && timingSafeEqual(value, secret);
}

function cookie(req, name) {
  return req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? '';
}

function setCookie(name, token, maxAge) {
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${explicitBase.startsWith('https:') ? '; Secure' : ''}`;
}

function hasSession(req) {
  const token = cookie(req, 'ges2_staff');
  return (sessions.get(token) ?? 0) > Date.now();
}

function requireStaff(req) {
  requireValue(hasSession(req), 'Войдите в рабочий хаб.', 401);
}

function signedPoint(point) {
  return createHmac('sha256', secrets.signing).update(`ges2-point:${point}`).digest('hex').slice(0, 24);
}

function validPoint(point, sig) {
  return Object.hasOwn(points, point) && matches(sig, signedPoint(point)) ? point : null;
}

function span(url) {
  const days = Number(url.searchParams.get('days') || 14);
  const end = today();
  requireValue([7, 14, 30].includes(days), 'Выберите 7, 14 или 30 дней.');
  return [shiftDay(end, 1 - days), end];
}

function selectedStore(req, url) {
  if (url.searchParams.get('mode') === 'live') {
    requireStaff(req);
    return store;
  }
  if (demoDay !== today()) {
    demo.close();
    demoDay = today();
    demo = sampleStore(demoDay);
  }
  return demo;
}

function parseCsv(value) {
  requireValue(typeof value === 'string' && value.trim(), 'Выберите непустой CSV.');
  const source = value.replace(/^\uFEFF/, '');
  const headerLine = source.split(/\r?\n/, 1)[0];
  const separator = headerLine.includes(';') ? ';' : ',';
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') { field += char; i++; }
      else { quoted = false; closed = true; }
    } else if (char === separator || char === '\n' || char === '\r') {
      row.push(field.trim());
      field = '';
      closed = false;
      if (char !== separator) {
        if (char === '\r' && source[i + 1] === '\n') i++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (char === '"' && !field && !closed) quoted = true;
    else {
      requireValue(!closed && char !== '"', 'Проверьте кавычки в CSV.');
      field += char;
    }
  }
  requireValue(!quoted, 'В CSV есть незакрытые кавычки.');
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  const header = rows.shift();
  return { header, rows };
}

function normalizeRows(source, data) {
  requireValue(Object.hasOwn(intakeSources, source), 'Неизвестный источник.', 404);
  let records = data.records;
  if (data.csv !== undefined) {
    const { header, rows } = parseCsv(data.csv);
    const columns = intakeSources[source].columns.split(',');
    requireValue(header?.length === columns.length && columns.every(key => header.includes(key)), `Ожидаются столбцы ${columns.join(', ')}.`);
    records = rows.map((row, i) => {
      requireValue(row.length === header.length, `Строка ${i + 2}: проверьте количество полей.`);
      return Object.fromEntries(header.map((key, j) => [key, row[j]]));
    });
  }
  requireValue(Array.isArray(records) && records.length > 0 && records.length <= 5000, 'Передайте от 1 до 5000 строк.');
  const latestDay = today();
  return records.map((record, index) => {
    const prefix = data.csv !== undefined ? `Строка ${index + 2}` : `Запись ${index + 1}`;
    requireValue(record && typeof record === 'object' && isDay(record.date) && record.date <= latestDay,
      `${prefix}: укажите дату YYYY-MM-DD, не позднее сегодняшней.`);
    const numeric = (key) => {
      const raw = record[key];
      requireValue((typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw))) &&
        Number.isSafeInteger(Number(raw)) && Number(raw) >= 0 && Number(raw) <= 1_000_000,
      `${prefix}: ${key} должно быть целым числом от 0 до 1 000 000.`);
      return Number(raw);
    };
    if (source === 'sensor') return [record.date, numeric('count')];
    requireValue(typeof record.id === 'string' && /^[\p{L}\d_.:-]{1,100}$/u.test(record.id),
      `${prefix}: укажите непустой id из букв, цифр, точки, дефиса, двоеточия или подчёркивания.`);
    if (source === 'tickets') return [record.id, record.date];
    const manual = numeric('manual');
    const sensor = numeric('sensor');
    const children = record.children == null || record.children === '' ? null : numeric('children');
    requireValue(children === null || children <= manual, `${prefix}: число детей не может превышать ручной подсчёт.`);
    requireValue(manual > 0, `${prefix}: ручной подсчёт должен быть больше нуля.`);
    return [record.id, record.date, sensor, manual, children];
  });
}

function csvCell(value) {
  const text = String(value ?? '');
  return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
}

function qrInfo(url, origin) {
  const point = url.searchParams.get('point') || 'prospect';
  requireValue(Object.hasOwn(points, point), 'Неизвестная точка размещения.');
  const link = new URL('/inside', explicitBase || origin);
  link.searchParams.set('point', point);
  link.searchParams.set('sig', signedPoint(point));
  return { point, href: link.href };
}

async function api(req, res, url, origin) {
  const route = url.pathname;
  const method = req.method;
  if (method === 'POST' && req.headers.origin) {
    requireValue([origin, explicitBase].includes(req.headers.origin), 'Запрос должен исходить с этого сайта.', 403);
  }
  if (route === '/api/guest' && method === 'GET') {
    const point = validPoint(url.searchParams.get('point'), url.searchParams.get('sig'));
    return json(res, { today: today(), point, plan: store.lastPlan(cookie(req, 'ges2_guest')) });
  }
  if (route === '/api/respond' && method === 'POST') {
    const data = await body(req);
    const day = today();
    requireValue(['visit', 'plan'].includes(data.kind) && Object.hasOwn(scenarios, data.scenario), 'Выберите один повод.');
    const planDay = data.kind === 'plan' && data.planDay ? data.planDay : null;
    requireValue(!planDay || (isDay(planDay) && planDay >= day && planDay <= shiftDay(day, 365)), 'Выберите дату в пределах года, начиная с сегодняшнего дня.');
    requireValue(data.email == null || typeof data.email === 'string', 'Укажите корректный email.');
    const email = data.email?.trim().toLowerCase() || null;
    requireValue(!email || (data.consent === true && email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)),
      'Проверьте email и отметьте согласие на коммуникации.');
    const previous = cookie(req, 'ges2_guest');
    const browser = /^[a-f0-9]{48}$/.test(previous) ? previous : random();
    const point = data.kind === 'visit' ? validPoint(data.point, data.sig) : null;
    store.record({ browser, kind: data.kind, scenario: data.scenario, planDay, point, email, day, created: new Date().toISOString() });
    return json(res, { scenario: data.scenario, planDay, day, point }, 200, { 'Set-Cookie': setCookie('ges2_guest', browser, 86400 * 90) });
  }
  if (route === '/api/forget' && method === 'POST') {
    const removed = store.forget(cookie(req, 'ges2_guest'));
    return json(res, removed, 200, { 'Set-Cookie': setCookie('ges2_guest', '', 0) });
  }
  if (route === '/api/session' && method === 'GET') return json(res, { authenticated: hasSession(req) });
  if (route === '/api/session' && method === 'POST') {
    const { key } = await body(req);
    const now = Date.now();
    if (key === null) {
      sessions.delete(cookie(req, 'ges2_staff'));
      return json(res, { authenticated: false }, 200, { 'Set-Cookie': setCookie('ges2_staff', '', 0) });
    }
    for (const [token, expires] of sessions) if (expires < now) sessions.delete(token);
    for (const [ip, a] of attempts) if (a.until < now) attempts.delete(ip);
    const ip = req.socket.remoteAddress;
    const attempt = attempts.get(ip) ?? { count: 0, until: now + 3 * 60 * 1000 };
    requireValue(attempt.count < 10, 'Слишком много попыток. Повторите через три минуты.', 429);
    if (!matches(key, adminKey)) {
      attempt.count++;
      attempts.set(ip, attempt);
      throw new UserError(401, 'Ключ доступа не совпал.');
    }
    attempts.delete(ip);
    const token = random(32);
    sessions.set(token, now + sessionTTL);
    return json(res, { authenticated: true }, 200, { 'Set-Cookie': setCookie('ges2_staff', token, sessionTTL / 1000) });
  }
  if (route === '/api/analytics' && method === 'GET') {
    return json(res, selectedStore(req, url).analytics(...span(url)));
  }
  if (route === '/api/export' && method === 'GET') {
    const selected = selectedStore(req, url);
    const scenario = url.searchParams.get('scenario') || null;
    requireValue(scenario === null || Object.hasOwn(scenarios, scenario), 'Неизвестный сценарий.');
    const rows = selected.contactRows(...span(url), scenario);
    const lines = rows.map(row => [row.email, scenarios[row.scenario].label, row.kind, row.consentAt].map(csvCell).join(';'));
    const filename = selected === demo ? 'ges2-crm-demo.csv' : 'ges2-crm.csv';
    return reply(res, 200, 'text/csv; charset=utf-8', '\uFEFF' + ['email;scenario;source;consent_at', ...lines].join('\r\n'),
      { 'Content-Disposition': `attachment; filename="${filename}"` });
  }
  if (route.startsWith('/api/ingest/') && method === 'POST') {
    const authorized = matches(req.headers.authorization, `Bearer ${ingestKey}`) || hasSession(req);
    requireValue(authorized, 'Нужен ключ источника или рабочая сессия.', 401);
    const source = route.split('/').at(-1);
    const records = normalizeRows(source, await body(req));
    const changed = store.ingest(source, records);
    return json(res, { total: records.length, changed, unchanged: records.length - changed });
  }
  if (['/api/qr', '/api/qr.svg'].includes(route) && method === 'GET') {
    requireStaff(req);
    const info = qrInfo(url, origin);
    if (route === '/api/qr') return json(res, info);
    const code = qrcode(0, 'M');
    code.addData(info.href);
    code.make();
    return reply(res, 200, 'image/svg+xml', code.createSvgTag(6, 24),
      url.searchParams.has('download') ? { 'Content-Disposition': `attachment; filename="ges2-${info.point}.svg"` } : {});
  }
  throw new UserError(404, 'Такого маршрута нет.');
}

const server = createServer(async (req, res) => {
  try {
    const origin = new URL(`http://${req.headers.host || 'localhost'}`).origin;
    const url = new URL(req.url, origin);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url, origin);
    if (!['GET', 'HEAD'].includes(req.method)) throw new UserError(405, 'Метод не поддерживается.');
    if (pages.has(url.pathname)) return reply(res, 200, 'text/html; charset=utf-8', readFileSync(resolve(root, 'public/index.html')));
    if (assets.has(url.pathname)) {
      return reply(res, 200, assets.get(url.pathname), readFileSync(resolve(root, `public${url.pathname}`)),
        ['.webp', '.ttf'].includes(extname(url.pathname)) ? { 'Cache-Control': 'public, max-age=3600' } : {});
    }
    throw new UserError(404, 'Страница не найдена.');
  } catch (error) {
    if (!(error instanceof UserError)) console.error(error);
    if (!res.headersSent) json(res, { error: error instanceof UserError ? error.message : 'Ошибка сервера. Повторите попытку.' }, error.status || 500);
  }
});

const port = Number(process.env.PORT || 4173);
const host = process.env.GES2_HOST || '127.0.0.1';
server.listen(port, host, () => {
  const actualPort = server.address().port;
  console.log(`Повод зайти: http://127.0.0.1:${actualPort}`);
  if (host === '0.0.0.0') {
    const available = Object.values(networkInterfaces()).flat().filter(item => item.family === 'IPv4' && !item.internal);
    for (const item of available) console.log(`Локальная сеть: http://${item.address}:${actualPort}`);
  }
  if (!process.env.GES2_ADMIN_KEY) console.log(`Ключ рабочего хаба: ${adminKey}`);
  if (!process.env.GES2_INGEST_KEY) console.log(`Ключ источников: ${ingestKey}`);
});
