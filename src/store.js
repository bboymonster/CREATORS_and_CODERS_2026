import { DatabaseSync } from 'node:sqlite';
import { scenarios } from '../public/content.js';

const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow', dateStyle: 'short' });
export const today = () => localDay.format(new Date());

export function shiftDay(day, offset) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function isDay(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function createStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS events (
      browser TEXT, kind TEXT, day TEXT, scenario TEXT NOT NULL, point TEXT, plan_day TEXT,
      created TEXT NOT NULL, point_at TEXT, PRIMARY KEY (browser, kind, day)
    );
    CREATE INDEX IF NOT EXISTS event_day ON events(day, kind);
    CREATE TABLE IF NOT EXISTS contacts (
      browser TEXT PRIMARY KEY, email TEXT NOT NULL, scenario TEXT NOT NULL,
      kind TEXT NOT NULL, day TEXT NOT NULL, consent_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sensor (date TEXT PRIMARY KEY, count INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS calibration (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, sensor INTEGER NOT NULL, manual INTEGER NOT NULL, children INTEGER
    );
    CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, date TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS ticket_day ON tickets(date);
    CREATE INDEX IF NOT EXISTS calibration_day ON calibration(date);
  `);
  if (!db.prepare('PRAGMA table_info(events)').all().some(column => column.name === 'point_at')) {
    db.exec('ALTER TABLE events ADD COLUMN point_at TEXT; UPDATE events SET point_at=created WHERE point IS NOT NULL');
  }

  function transaction(callback) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const saveEvent = db.prepare(`
    INSERT INTO events (browser, kind, day, scenario, point, plan_day, created, point_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(browser, kind, day) DO UPDATE SET scenario=excluded.scenario,
      point=coalesce(events.point, excluded.point), point_at=coalesce(events.point_at, excluded.point_at),
      plan_day=excluded.plan_day, created=excluded.created
  `);
  const saveContact = db.prepare(`
    INSERT INTO contacts VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(browser) DO UPDATE SET email=excluded.email, scenario=excluded.scenario,
      kind=excluded.kind, day=excluded.day, consent_at=excluded.consent_at
  `);
  const writers = {
    sensor: db.prepare('INSERT INTO sensor VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET count=excluded.count WHERE count<>excluded.count'),
    calibration: db.prepare(`INSERT INTO calibration VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET date=excluded.date, sensor=excluded.sensor, manual=excluded.manual, children=excluded.children
      WHERE (date, sensor, manual, children) IS NOT (excluded.date, excluded.sensor, excluded.manual, excluded.children)`),
    tickets: db.prepare('INSERT INTO tickets VALUES (?, ?) ON CONFLICT(id) DO NOTHING'),
  };

  function record(event) {
    transaction(() => {
      saveEvent.run(event.browser, event.kind, event.day, event.scenario, event.point, event.planDay, event.created,
        event.point ? event.created : null);
      if (event.email) saveContact.run(event.browser, event.email, event.scenario, event.kind, event.day, event.created);
    });
  }

  function forget(browser) {
    return transaction(() => ({
      responses: db.prepare('DELETE FROM events WHERE browser=?').run(browser).changes,
      contacts: db.prepare('DELETE FROM contacts WHERE browser=?').run(browser).changes,
    }));
  }

  function lastPlan(browser) {
    return db.prepare(`SELECT scenario, plan_day AS planDay, day FROM events
      WHERE browser=? AND kind='plan' ORDER BY day DESC LIMIT 1`).get(browser) ?? null;
  }

  function ingest(source, rows) {
    return transaction(() => rows.reduce((count, values) => count + writers[source].run(...values).changes, 0));
  }

  function analytics(start, end) {
    const sensor = db.prepare('SELECT date, count FROM sensor WHERE date BETWEEN ? AND ? ORDER BY date').all(start, end);
    const tickets = db.prepare('SELECT date, count(*) AS count FROM tickets WHERE date BETWEEN ? AND ? GROUP BY date').all(start, end);
    const dayMarks = db.prepare(`SELECT day, count(*) AS visits, sum(point IS NOT NULL) AS qr FROM events
      WHERE kind='visit' AND day BETWEEN ? AND ? GROUP BY day`).all(start, end);
    const samples = db.prepare('SELECT * FROM calibration WHERE date BETWEEN ? AND ?').all(start, end);
    const counts = db.prepare(`SELECT kind, scenario, count(*) AS count FROM events
      WHERE day BETWEEN ? AND ? GROUP BY kind, scenario`).all(start, end);
    const covered = new Set(sensor.map(row => row.date));
    const marksByDay = Object.fromEntries(dayMarks.map(row => [row.day, row]));
    const ticketsByDay = Object.fromEntries(tickets.map(row => [row.date, row.count]));
    const rawByDay = Object.fromEntries(sensor.map(row => [row.date, row.count]));
    const sampleSensor = samples.reduce((sum, row) => sum + row.sensor, 0);
    const sampleManual = samples.reduce((sum, row) => sum + row.manual, 0);
    const factor = sampleSensor > 0 && sampleManual > 0 ? sampleManual / sampleSensor : null;
    const series = [];
    for (let day = start; day <= end; day = shiftDay(day, 1)) {
      const raw = rawByDay[day] ?? null;
      series.push({ day, raw, estimate: raw !== null && factor !== null ? Math.round(raw * factor) : null,
        marks: marksByDay[day]?.visits ?? 0, qr: marksByDay[day]?.qr ?? 0, tickets: ticketsByDay[day] ?? 0 });
    }
    const raw = sensor.length ? sensor.reduce((sum, row) => sum + row.count, 0) : null;
    const estimate = factor !== null && raw !== null ? series.reduce((sum, row) => sum + (row.estimate ?? 0), 0) : null;
    const unique = db.prepare(`SELECT count(DISTINCT browser) AS count FROM events
      WHERE kind='visit' AND day BETWEEN ? AND ?`).get(start, end).count;
    const linked = db.prepare(`SELECT count(DISTINCT p.browser) AS count FROM events p
      WHERE p.kind='plan' AND p.day BETWEEN ? AND ? AND EXISTS (
        SELECT 1 FROM events v WHERE v.browser=p.browser AND v.kind='visit' AND v.point IS NOT NULL
          AND v.day>=p.day AND v.day<=? AND v.point_at>p.created
      )`).get(start, end, end).count;
    const contacts = db.prepare('SELECT count(DISTINCT email) AS count FROM contacts WHERE day BETWEEN ? AND ?').get(start, end).count;
    const pointCounts = db.prepare(`SELECT point, count(*) AS count FROM events
      WHERE kind='visit' AND point IS NOT NULL AND day BETWEEN ? AND ? GROUP BY point`).all(start, end);

    function mix(kind) {
      const entries = Object.entries(scenarios).map(([key, scenario]) => ({
        key, ...scenario, count: counts.find(row => row.kind === kind && row.scenario === key)?.count ?? 0,
      })).sort((a, b) => b.count - a.count);
      const total = entries.reduce((sum, row) => sum + row.count, 0);
      const classified = entries.filter(row => row.leisure !== null).reduce((sum, row) => sum + row.count, 0);
      const leisure = entries.filter(row => row.leisure).reduce((sum, row) => sum + row.count, 0);
      return { entries, total, classified, leisure, share: classified ? leisure / classified : null };
    }

    const comparableQr = dayMarks.filter(row => covered.has(row.day)).reduce((sum, row) => sum + row.qr, 0);
    const qr = dayMarks.reduce((sum, row) => sum + row.qr, 0);
    const children = samples.filter(row => row.children !== null);
    return {
      start, end, series, raw, estimate, coveredDays: sensor.length, unique, linked, contacts, pointCounts,
      visits: mix('visit'), plans: mix('plan'), qr, comparableQr,
      coverage: estimate > 0 ? comparableQr / estimate : null,
      tickets: tickets.reduce((sum, row) => sum + row.count, 0),
      sample: { count: samples.length, sensor: sampleSensor, manual: sampleManual, factor,
        children: children.length ? children.reduce((sum, row) => sum + row.children, 0) : null },
    };
  }

  function contactRows(start, end, scenario) {
    return db.prepare(`SELECT email, scenario, kind, consent_at AS consentAt FROM (
      SELECT *, row_number() OVER (PARTITION BY email ORDER BY consent_at DESC, browser) AS choice FROM contacts
    ) WHERE choice=1 AND day BETWEEN ? AND ? AND (? IS NULL OR scenario=?) ORDER BY email`).all(start, end, scenario, scenario);
  }

  return { record, forget, lastPlan, ingest, analytics, contactRows, close: () => db.close() };
}

export function sampleStore(end) {
  const store = createStore(':memory:');
  const days = Array.from({ length: 30 }, (_, i) => shiftDay(end, i - 29));
  const keys = ['art', 'friends', 'art', 'walk', 'family', 'friends', 'art', 'walk', 'work', 'family', 'other'];
  const sensor = [];
  const calibration = [];
  const tickets = [];
  days.forEach((day, i) => {
    const weekday = new Date(day).getUTCDay();
    const weekend = weekday === 0 || weekday === 6;
    const raw = 315 + ((i * 173 + i * i * 7) % 195) + (weekend ? 264 : 0) + Math.floor(i * 2.6);
    sensor.push([day, raw]);
    if (i % 4 === 1 || i % 7 === 0) {
      const observed = 50 + (i * 11) % 39;
      const children = Math.round(observed * (weekend ? 0.19 : 0.11));
      calibration.push([`учебный-${i}`, day, observed, observed + children + i % 3, children]);
    }
    for (let t = 0; t < Math.round(raw * (0.17 + (i % 4) / 100)); t++) tickets.push([`учебный-${i}-${t}`, day]);
    for (let j = 0; j < Math.round(raw * 0.052) + i % 6; j++) {
      const kind = 'visit';
      const browser = `guest-${(i * 23 + j) % 460}`;
      const scenario = keys[(i * 3 + j) % keys.length];
      const point = j % 13 === 0 ? null : ['prospect', 'prospect', 'exit', 'info'][j % 4];
      const created = `${day}T14:00:00.000Z`;
      const email = j % 17 === 0 ? `${browser}@example.invalid` : null;
      store.record({ browser, kind, day, scenario, point, created, email, planDay: null });
    }
    for (let j = 0; j < 13 + i % 8; j++) {
      store.record({ browser: `guest-${((i + 2) * 23 + j + (j > 3 ? 181 : 0)) % 460}`, kind: 'plan', day,
        scenario: keys[(j * 3 + i) % keys.length], point: null, created: `${day}T09:00:00.000Z`, planDay: shiftDay(day, 2), email: null });
    }
  });
  store.ingest('sensor', sensor);
  store.ingest('calibration', calibration);
  store.ingest('tickets', tickets);
  return store;
}
