// Speicher fuer Herzen und Besucherzahl von seydomusic.com (Cloudflare Worker + D1)
const ORIGINS = ['https://seydomusic.com', 'https://www.seydomusic.com', 'http://seydomusic.com', 'http://localhost:4173'];
const SONGS = 'https://raw.githubusercontent.com/seydocontent-create/seydomusic/main/data/songs.json';
const SONG = /^[A-Za-z0-9]{22}$/;
const DEVICE = /^[0-9a-f-]{36}$/;
const BOT = /bot|crawl|spider|preview|headless|facebookexternalhit|whatsapp|curl/i;

let songIds = null;
let songIdsAt = 0;
async function knownSong(id) {
  if (!songIds || Date.now() - songIdsAt > 600000 || !songIds.has(id)) {
    if (songIds && Date.now() - songIdsAt < 30000) return songIds.has(id);
    const res = await fetch(SONGS);
    if (res.ok) songIds = new Map((await res.json()).songs.map((s) => [s.id, s.title]));
    songIdsAt = Date.now();
  }
  return !!songIds && songIds.has(id);
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

const fmt = (n) => n.toLocaleString('de-DE');

/* ---------- Telegram ---------- */
async function telegram(env, method, body) {
  const res = await fetch(`${env.TELEGRAM_API || 'https://api.telegram.org'}/bot${env.TELEGRAM_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!out.ok) console.error('Telegram', method, res.status, out.description);
  return out;
}
const pairCode = async (env) => (await sha(`start|${env.ADMIN_KEY}`)).slice(0, 12);
const hookSecret = async (env) => (await sha(`hook|${env.ADMIN_KEY}`)).slice(0, 48);

// kind: 'visits' oder 'hearts'; jede Art hat ihr eigenes Limit je 10 Minuten
const MAX = { visits: 5, hearts: 20 };
const SENT = { visits: 'sent', hearts: 'sent_hearts' };
async function tell(env, kind, text) {
  if (!env.TELEGRAM_TOKEN) return;
  const col = SENT[kind];
  const free = await env.DB.prepare(`UPDATE notify SET ${col} = ${col} + 1 WHERE id = 1 AND chat IS NOT NULL AND ${col} < ? RETURNING chat`).bind(MAX[kind]).first();
  if (free) await telegram(env, 'sendMessage', { chat_id: free.chat, text });
  else await env.DB.prepare(`UPDATE notify SET ${kind} = ${kind} + 1 WHERE id = 1 AND chat IS NOT NULL`).run();
}

// alle 10 Minuten: Aufgestautes zusammenfassen, Bremse loesen
async function digest(env) {
  if (!env.TELEGRAM_TOKEN) return;
  const row = await env.DB.prepare('SELECT chat, visits, hearts FROM notify WHERE id = 1').first();
  await env.DB.prepare('UPDATE notify SET sent = 0, sent_hearts = 0, visits = visits - ?, hearts = hearts - ? WHERE id = 1').bind(row.visits, row.hearts).run();
  const parts = [];
  if (row.visits) parts.push(`👀 ${fmt(row.visits)} ${row.visits === 1 ? 'weiterer Besucher' : 'weitere Besucher'}`);
  if (row.hearts) parts.push(`❤️ ${fmt(row.hearts)} ${row.hearts === 1 ? 'weiteres Herz' : 'weitere Herzen'}`);
  if (parts.length && row.chat) await telegram(env, 'sendMessage', { chat_id: row.chat, text: `Gerade ist viel los:\n${parts.join('\n')}` });
}

async function setupTelegram(req, env) {
  if ((await sha(req.headers.get('X-Key') || '')) !== (await sha(env.ADMIN_KEY))) return [401, { error: 'falscher Schluessel' }];
  if (!env.TELEGRAM_TOKEN) return [409, { error: 'TELEGRAM_TOKEN fehlt' }];
  const me = await telegram(env, 'getMe', {});
  if (!me.ok) return [502, { error: 'Telegram lehnt den Schluessel ab' }];
  const hook = await telegram(env, 'setWebhook', { url: `${new URL(req.url).origin}/telegram`, secret_token: await hookSecret(env), allowed_updates: ['message'] });
  return [hook.ok ? 200 : 502, { ok: !!hook.ok, link: `https://t.me/${me.result.username}?start=${await pairCode(env)}` }];
}

async function telegramUpdate(req, env) {
  if (!env.TELEGRAM_TOKEN || req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== (await hookSecret(env))) return [401, {}];
  const { message } = await req.json();
  const chat = message?.chat?.type === 'private' ? String(message.chat.id) : null;
  const text = message?.text || '';
  if (!chat) return [200, {}];
  if (text === `/start ${await pairCode(env)}`) {
    await env.DB.prepare('UPDATE notify SET chat = ?, sent = 0, sent_hearts = 0, visits = 0, hearts = 0 WHERE id = 1').bind(chat).run();
    await telegram(env, 'sendMessage', { chat_id: chat, text: 'Verbunden! Ab jetzt melde ich mich, wenn jemand auf seydomusic.com ist oder einen Song liked.\n\nMit /stand bekommst du die aktuellen Zahlen.' });
  } else if (text === '/stand' && chat === (await env.DB.prepare('SELECT chat FROM notify WHERE id = 1').first('chat'))) {
    const n = await env.DB.prepare('SELECT COALESCE(SUM(n), 0) AS total, COALESCE(SUM(CASE WHEN day = ? THEN n END), 0) AS heute FROM days').bind(today()).first();
    const top = await env.DB.prepare('SELECT song, COUNT(*) AS n FROM likes GROUP BY song ORDER BY n DESC LIMIT 3').all();
    const lines = [];
    for (const r of top.results) { await knownSong(r.song); lines.push(`❤️ ${fmt(r.n)}  ${songIds?.get(r.song) || r.song}`); }
    await telegram(env, 'sendMessage', { chat_id: chat, text: `👀 Heute: ${fmt(n.heute)}\n👀 Insgesamt: ${fmt(n.total)}${lines.length ? `\n\nFan-Favoriten:\n${lines.join('\n')}` : ''}` });
  }
  return [200, {}];
}

// Kontaktformular: geht ohne Zwischenspeichern in den Telegram-Chat
async function contact(req, env) {
  const f = await req.json();
  const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  if (f._gotcha) return [200, { ok: true }];
  const name = clean(f.name, 100).replace(/\s+/g, ' ');
  const email = clean(f.email, 200);
  const message = clean(f.message, 3000);
  if (!name || !message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return [400, { error: 'ungueltig' }];
  const chat = env.TELEGRAM_TOKEN && (await env.DB.prepare('SELECT chat FROM notify WHERE id = 1').first('chat'));
  if (!chat) return [503, { error: 'nicht verbunden' }];
  const sent = await telegram(env, 'sendMessage', {
    chat_id: chat, link_preview_options: { is_disabled: true },
    text: `✉️ Nachricht über deine Website\n\nVon: ${name}\nAntwort an: ${email}\n\n${message}\n\n(Von einem Besucher geschrieben, Links nur öffnen, wenn du der Person traust.)`,
  });
  return sent.ok ? [200, { ok: true }] : [502, { error: 'nicht zugestellt' }];
}

async function likeCounts(db) {
  const { results } = await db.prepare('SELECT song, COUNT(*) AS n FROM likes GROUP BY song').all();
  return Object.fromEntries(results.map((r) => [r.song, r.n]));
}

async function like(req, env, ctx) {
  const db = env.DB;
  const { song, device, on } = await req.json();
  if (!SONG.test(song) || !DEVICE.test(device) || typeof on !== 'boolean') return [400, { error: 'ungueltig' }];
  if (on && !(await knownSong(song))) return [404, { error: 'unbekannter Song' }];
  const done = await db.prepare(on ? 'INSERT OR IGNORE INTO likes (song, device) VALUES (?, ?)' : 'DELETE FROM likes WHERE song = ? AND device = ?')
    .bind(song, device).run();
  const n = await db.prepare('SELECT COUNT(*) AS n FROM likes WHERE song = ?').bind(song).first('n');
  if (on && done.meta.changes) ctx.waitUntil(tell(env, 'hearts', `❤️ „${songIds.get(song)}“ wurde geliked (jetzt ${fmt(n)} ${n === 1 ? 'Herz' : 'Herzen'})`));
  return [200, { song, n }];
}

async function visit(req, env, ip) {
  const db = env.DB;
  const ua = req.headers.get('User-Agent') || '';
  if (!ua || BOT.test(ua)) return;
  const day = today();
  const fresh = await db.prepare('INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)').bind(day, crypto.randomUUID()).run();
  if (fresh.meta.changes) {
    await db.batch([
      db.prepare('DELETE FROM seen WHERE day < ?').bind(day),
      db.prepare('DELETE FROM salts WHERE day < ?').bind(day),
    ]);
  }
  const salt = await db.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first('salt');
  const added = await db.prepare('INSERT OR IGNORE INTO seen (day, hash) VALUES (?, ?)').bind(day, await sha(`${salt}|${ip}|${ua}`)).run();
  if (added.meta.changes) {
    const n = await db.prepare('INSERT INTO days (day, n) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1 RETURNING n').bind(day).first('n');
    await tell(env, 'visits', `👀 Jemand ist gerade auf deiner Website (heute schon ${fmt(n)})`);
  }
}

async function numbers(req, env) {
  const given = await sha(req.headers.get('X-Key') || '');
  if (!env.ADMIN_KEY || given !== (await sha(env.ADMIN_KEY))) return [401, { error: 'falscher Schluessel' }];
  const { results } = await env.DB.prepare('SELECT day, n FROM days ORDER BY day DESC').all();
  return [200, { total: results.reduce((a, r) => a + r.n, 0), days: results.slice(0, 30), likes: await likeCounts(env.DB) }];
}

const PAGE = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Besucher</title>
<style>body{background:#14100f;color:#f6f1ec;font:18px/1.5 "Helvetica Neue",Arial,sans-serif;max-width:560px;margin:0 auto;padding:48px 22px}b{display:block;font-size:92px;letter-spacing:-.05em;line-height:1}table{width:100%;margin-top:36px;border-collapse:collapse}td{padding:9px 0;border-top:1px solid #fff3}td+td{text-align:right}</style>
<b id="t">…</b><span id="s">Besucher insgesamt</span><table id="d"></table>
<script>fetch('/zahlen',{headers:{'X-Key':location.hash.slice(1)}}).then(async r=>{if(!r.ok)throw 0;const x=await r.json();t.textContent=x.total.toLocaleString('de-DE');const L=Object.values(x.likes).reduce((a,b)=>a+b,0);s.textContent='Besucher insgesamt, '+L.toLocaleString('de-DE')+' Herzen';for(const r of x.days){const w=d.insertRow();w.insertCell().textContent=new Date(r.day).toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'long'});w.insertCell().textContent=r.n.toLocaleString('de-DE')}}).catch(()=>{t.textContent='–';s.textContent='Dieser Link stimmt nicht.'})</script></html>`;

export default {
  async scheduled(event, env) { await digest(env); },
  async fetch(req, env, ctx) {
    const { pathname } = new URL(req.url);
    const origin = req.headers.get('Origin');
    const allowed = ORIGINS.includes(origin);
    const headers = { Vary: 'Origin', 'Cache-Control': 'no-store' };
    if (allowed) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
    }
    const json = (status, body) => Response.json(body, { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      if (req.method === 'GET' && pathname === '/besucher') {
        return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' } });
      }
      const ip = req.headers.get('CF-Connecting-IP') || 'lokal';
      if (req.method === 'GET' && pathname === '/likes') return json(200, await likeCounts(env.DB));
      if (req.method === 'POST' && pathname === '/telegram') return json(...(await telegramUpdate(req, env)));
      if (env.LIMIT && !(await env.LIMIT.limit({ key: ip })).success) return json(429, { error: 'zu schnell' });
      if (req.method === 'GET' && pathname === '/zahlen') return json(...(await numbers(req, env)));
      if (req.method === 'POST' && pathname === '/telegram/verbinden') return json(...(await setupTelegram(req, env)));
      if (req.method === 'POST' && allowed && pathname === '/like') return json(...(await like(req, env, ctx)));
      if (req.method === 'POST' && allowed && pathname === '/contact') {
        if (env.CONTACT_LIMIT && !(await env.CONTACT_LIMIT.limit({ key: ip })).success) return json(429, { error: 'zu schnell' });
        return json(...(await contact(req, env)));
      }
      if (req.method === 'POST' && allowed && pathname === '/visit') {
        ctx.waitUntil(visit(req, env, ip));
        return new Response(null, { status: 204, headers });
      }
      return json(404, { error: 'nicht gefunden' });
    } catch (e) {
      console.error(e);
      return json(500, { error: 'Fehler' });
    }
  },
};
