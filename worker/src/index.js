// Tables API for "Маса за водка": a Cloudflare Worker in front of a D1 (SQLite) database.
//
//   POST   /rooms                     {name}                      open a new table       (needs key)
//   GET    /leaderboard?room=CODE     this hour's tournament: tables ranked by vodka drunk
//   GET    /rooms/{code}?rev=N        room state, or {rev, same:true} when nothing changed since rev N;
//                                     always carries the leaderboard as "lb"
//   PUT    /rooms/{code}/me           {name}                      sit down / rename      (needs key)
//   POST   /rooms/{code}/entries      {type, kind?, ml?, level?, note?, img?}            (needs key)
//   DELETE /rooms/{code}/entries/{id} only the author's own entry                        (needs key)
//   PUT    /rooms/{code}/entries/{id}/cheer   say "cheers" to an entry                 (needs key)
//   DELETE /rooms/{code}/entries/{id}/cheer   take it back                             (needs key)
//   GET    /rooms/{code}/photos/{id}  the JPEG of a photo entry
//
// The key is a random string each device makes once and sends as "Authorization: Bearer <key>".
// A person's public uid is a hash of that key, so nobody can write or delete as someone else.

const ROOM = /^[A-Z0-9]{4,12}$/;
const KEY = /^[A-Za-z0-9_-]{20,64}$/;
const IMG_PREFIX = 'data:image/jpeg;base64,';
const MAX_BODY = 300000;
const MAX_IMG = 200000;
const MAX_ENTRIES = 3000;
const MAX_MEMBERS = 60;
const HOUR = 3600000;
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// What a drink entry can be: typical strength (% alcohol) and the amounts accepted, in ml.
const KINDS = {
  vodka: { abv: 40, min: 20, max: 200 },
  rakia: { abv: 40, min: 20, max: 200 },
  whisky: { abv: 40, min: 20, max: 200 },
  gin: { abv: 40, min: 20, max: 200 },
  beer: { abv: 5, min: 100, max: 1000 },
  wine: { abv: 12, min: 50, max: 500 },
};

// A drink as ml of vodka with the same pure alcohol. Entries from before kinds existed are vodka.
function vodkaMl(kind, ml) {
  return Math.round(((ml || 0) * (KINDS[kind] || KINDS.vodka).abv) / 40);
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function uidOf(request) {
  const m = /^Bearer (.+)$/.exec(request.headers.get('Authorization') || '');
  if (!m || !KEY.test(m[1])) throw new HttpError(401, 'missing or malformed key');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1]));
  return [...new Uint8Array(digest)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function body(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'body too large');
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new HttpError(400, 'body is not JSON');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'body must be an object');
  return data;
}

function cleanName(value, what) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 24) throw new HttpError(400, what + ' must be 1 to 24 characters');
  return name;
}

function bump(db, room) {
  return db.prepare('UPDATE rooms SET rev = rev + 1 WHERE code = ?1').bind(room);
}

// The tournament: every clock hour is a round, tables are ranked by the pure alcohol logged in that hour.
// "hourly.ml" is that alcohol expressed as ml of vodka, so drinks of different strength compare fairly.
// Totals per table and hour are kept in "hourly" as drinks come and go, so reading the board is cheap.
// Room codes never leave through the board: a table can only be joined by someone who has its code.
function boardQueries(db, now) {
  const hour = Math.floor(now / HOUR);
  const sql =
    'SELECT h.room AS code, r.name, h.ml, h.n FROM hourly h JOIN rooms r ON r.code = h.room ' +
    'WHERE h.hour = ?1 AND h.n > 0 ORDER BY h.ml DESC, h.n, h.room LIMIT ?2';
  return [db.prepare(sql).bind(hour, 20), db.prepare(sql).bind(hour - 1, 3)];
}

function board(now, room, current, previous) {
  const hour = Math.floor(now / HOUR);
  const shape = (res) => res.results.map((x) => ({ name: x.name || 'Маса', ml: x.ml, n: x.n, mine: x.code === room }));
  return { now, start: hour * HOUR, end: (hour + 1) * HOUR, tables: shape(current), last: shape(previous) };
}

async function getBoard(db, url) {
  const now = Date.now();
  const [current, previous] = await db.batch(boardQueries(db, now));
  return json(board(now, url.searchParams.get('room') || '', current, previous));
}

async function createRoom(db, request) {
  await uidOf(request);
  const data = await body(request);
  const name = cleanName(data.name, 'table name');
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => CODE_ABC[b % CODE_ABC.length]).join('');
    const res = await db.prepare('INSERT OR IGNORE INTO rooms (code, rev, created, name) VALUES (?1, 0, ?2, ?3)').bind(code, Date.now(), name).run();
    if (res.meta.changes) return json({ code, name }, 201);
  }
  throw new HttpError(500, 'could not make a table code');
}

async function getRoom(db, room, url) {
  const now = Date.now();
  const [meta, current, previous] = await db.batch([
    db.prepare('SELECT rev, name FROM rooms WHERE code = ?1').bind(room),
    ...boardQueries(db, now),
  ]);
  const row = meta.results[0];
  if (!row) throw new HttpError(404, 'no such table');
  const lb = board(now, room, current, previous);
  if (url.searchParams.get('rev') === String(row.rev)) return json({ rev: row.rev, same: true, lb });
  const [members, entries, cheers] = await db.batch([
    db.prepare('SELECT uid, name, joined FROM members WHERE room = ?1 ORDER BY joined, uid').bind(room),
    db.prepare('SELECT id, uid, type, t, kind, ml, level, note FROM entries WHERE room = ?1 ORDER BY id').bind(room),
    db.prepare('SELECT entry_id, uid FROM cheers WHERE room = ?1').bind(room),
  ]);
  const by = {};
  for (const c of cheers.results) (by[c.entry_id] = by[c.entry_id] || []).push(c.uid);
  for (const e of entries.results) if (by[e.id]) e.c = by[e.id];
  return json({ rev: row.rev, name: row.name || 'Маса', members: members.results, entries: entries.results, lb });
}

async function putMe(db, room, request) {
  const uid = await uidOf(request);
  const data = await body(request);
  const name = cleanName(data.name, 'name');
  const [exists, known, count] = await db.batch([
    db.prepare('SELECT 1 AS ok FROM rooms WHERE code = ?1').bind(room),
    db.prepare('SELECT 1 AS ok FROM members WHERE room = ?1 AND uid = ?2').bind(room, uid),
    db.prepare('SELECT COUNT(*) AS n FROM members WHERE room = ?1').bind(room),
  ]);
  if (!exists.results.length) throw new HttpError(404, 'no such table');
  if (!known.results.length && count.results[0].n >= MAX_MEMBERS) throw new HttpError(409, 'the table is full');
  await db.batch([
    db
      .prepare('INSERT INTO members (room, uid, name, joined) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(room, uid) DO UPDATE SET name = excluded.name')
      .bind(room, uid, name, Date.now()),
    bump(db, room),
  ]);
  return json({ uid });
}

function jpegBytes(img) {
  if (typeof img !== 'string' || !img.startsWith(IMG_PREFIX) || img.length > MAX_IMG) throw new HttpError(400, 'img must be a small JPEG data URL');
  let bin;
  try {
    bin = atob(img.slice(IMG_PREFIX.length));
  } catch (e) {
    throw new HttpError(400, 'img is not valid base64');
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new HttpError(400, 'img is not a JPEG');
  return bytes;
}

async function postEntry(db, room, request) {
  const uid = await uidOf(request);
  const data = await body(request);
  const type = data.type;
  let kind = null;
  let ml = null;
  let level = null;
  let note = null;
  let jpeg = null;
  if (type === 'drink') {
    kind = data.kind == null ? 'vodka' : data.kind;
    const k = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
    if (!k) throw new HttpError(400, 'unknown kind of drink');
    if (!Number.isInteger(data.ml) || data.ml < k.min || data.ml > k.max) throw new HttpError(400, `ml must be a whole number from ${k.min} to ${k.max}`);
    ml = data.ml;
  } else if (type === 'mood') {
    if (!Number.isInteger(data.level) || data.level < 0 || data.level > 4) throw new HttpError(400, 'level must be 0 to 4');
    level = data.level;
    if (data.note != null) {
      if (typeof data.note !== 'string' || data.note.length > 120) throw new HttpError(400, 'note must be at most 120 characters');
      note = data.note.trim() || null;
    }
  } else if (type === 'photo') {
    jpeg = jpegBytes(data.img);
  } else if (type !== 'water') {
    throw new HttpError(400, 'unknown entry type');
  }

  const [member, count] = await db.batch([
    db.prepare('SELECT 1 AS ok FROM members WHERE room = ?1 AND uid = ?2').bind(room, uid),
    db.prepare('SELECT COUNT(*) AS n FROM entries WHERE room = ?1').bind(room),
  ]);
  if (!member.results.length) throw new HttpError(403, 'sit down at the table first');
  if (count.results[0].n >= MAX_ENTRIES) throw new HttpError(409, 'the table log is full');

  const now = Date.now();
  const ins = await db
    .prepare('INSERT INTO entries (room, uid, type, t, ml, level, note, kind) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) RETURNING id')
    .bind(room, uid, type, now, ml, level, note, kind)
    .first();
  const after = [bump(db, room)];
  if (jpeg) after.unshift(db.prepare('INSERT INTO photos (entry_id, room, jpeg) VALUES (?1, ?2, ?3)').bind(ins.id, room, jpeg));
  if (type === 'drink') {
    after.unshift(
      db
        .prepare('INSERT INTO hourly (room, hour, ml, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT(room, hour) DO UPDATE SET ml = ml + excluded.ml, n = n + 1')
        .bind(room, Math.floor(now / HOUR), vodkaMl(kind, ml))
    );
  }
  await db.batch(after);
  return json({ id: ins.id }, 201);
}

async function deleteEntry(db, room, id, request) {
  const uid = await uidOf(request);
  const gone = await db
    .prepare('DELETE FROM entries WHERE id = ?1 AND room = ?2 AND uid = ?3 RETURNING type, t, ml, kind')
    .bind(id, room, uid)
    .first();
  if (!gone) throw new HttpError(404, 'no such entry of yours');
  const after = [
    db.prepare('DELETE FROM photos WHERE entry_id = ?1').bind(id),
    db.prepare('DELETE FROM cheers WHERE entry_id = ?1').bind(id),
    bump(db, room),
  ];
  if (gone.type === 'drink') {
    after.unshift(
      db.prepare('UPDATE hourly SET ml = ml - ?3, n = n - 1 WHERE room = ?1 AND hour = ?2').bind(room, Math.floor(gone.t / HOUR), vodkaMl(gone.kind, gone.ml))
    );
  }
  await db.batch(after);
  return json({ ok: true });
}

async function setCheer(db, room, id, request, on) {
  const uid = await uidOf(request);
  const [member, entry] = await db.batch([
    db.prepare('SELECT 1 AS ok FROM members WHERE room = ?1 AND uid = ?2').bind(room, uid),
    db.prepare('SELECT 1 AS ok FROM entries WHERE id = ?1 AND room = ?2').bind(id, room),
  ]);
  if (!member.results.length) throw new HttpError(403, 'sit down at the table first');
  if (!entry.results.length) throw new HttpError(404, 'no such entry');
  const res = on
    ? await db.prepare('INSERT OR IGNORE INTO cheers (entry_id, room, uid) VALUES (?1, ?2, ?3)').bind(id, room, uid).run()
    : await db.prepare('DELETE FROM cheers WHERE entry_id = ?1 AND uid = ?2').bind(id, uid).run();
  if (res.meta.changes) await bump(db, room).run();
  return json({ ok: true });
}

async function getPhoto(db, room, id) {
  const row = await db.prepare('SELECT jpeg FROM photos WHERE entry_id = ?1 AND room = ?2').bind(id, room).first();
  if (!row) throw new HttpError(404, 'no such photo');
  return new Response(new Uint8Array(row.jpeg), {
    headers: {
      ...CORS,
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=604800, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function route(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const method = request.method;
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!parts.length && method === 'GET') return json({ ok: true, service: 'vodka-masa' });
  const db = env.DB;
  if (parts.length === 1 && parts[0] === 'leaderboard' && method === 'GET') return getBoard(db, url);
  if (parts.length === 1 && parts[0] === 'rooms' && method === 'POST') return createRoom(db, request);
  if (parts[0] !== 'rooms' || !ROOM.test(parts[1] || '')) throw new HttpError(404, 'not found');
  const room = parts[1];
  const id = /^[0-9]{1,15}$/.test(parts[3] || '') ? Number(parts[3]) : null;

  if (parts.length === 2 && method === 'GET') return getRoom(db, room, url);
  if (parts.length === 3 && parts[2] === 'me' && method === 'PUT') return putMe(db, room, request);
  if (parts.length === 3 && parts[2] === 'entries' && method === 'POST') return postEntry(db, room, request);
  if (parts.length === 4 && parts[2] === 'entries' && id !== null && method === 'DELETE') return deleteEntry(db, room, id, request);
  if (parts.length === 5 && parts[2] === 'entries' && id !== null && parts[4] === 'cheer' && (method === 'PUT' || method === 'DELETE')) {
    return setCheer(db, room, id, request, method === 'PUT');
  }
  if (parts.length === 4 && parts[2] === 'photos' && id !== null && method === 'GET') return getPhoto(db, room, id);
  throw new HttpError(404, 'not found');
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'server error' }, 500);
    }
  },
};
