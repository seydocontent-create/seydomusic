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
    if (res.ok) songIds = new Set((await res.json()).songs.map((s) => s.id));
    songIdsAt = Date.now();
  }
  return !!songIds && songIds.has(id);
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

async function likeCounts(db) {
  const { results } = await db.prepare('SELECT song, COUNT(*) AS n FROM likes GROUP BY song').all();
  return Object.fromEntries(results.map((r) => [r.song, r.n]));
}

async function like(req, db) {
  const { song, device, on } = await req.json();
  if (!SONG.test(song) || !DEVICE.test(device) || typeof on !== 'boolean') return [400, { error: 'ungueltig' }];
  if (on && !(await knownSong(song))) return [404, { error: 'unbekannter Song' }];
  await db.prepare(on ? 'INSERT OR IGNORE INTO likes (song, device) VALUES (?, ?)' : 'DELETE FROM likes WHERE song = ? AND device = ?')
    .bind(song, device).run();
  const n = await db.prepare('SELECT COUNT(*) AS n FROM likes WHERE song = ?').bind(song).first('n');
  return [200, { song, n }];
}

async function visit(req, db, ip) {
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
    await db.prepare('INSERT INTO days (day, n) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1').bind(day).run();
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
      if (env.LIMIT && !(await env.LIMIT.limit({ key: ip })).success) return json(429, { error: 'zu schnell' });
      if (req.method === 'GET' && pathname === '/zahlen') return json(...(await numbers(req, env)));
      if (req.method === 'POST' && allowed && pathname === '/like') return json(...(await like(req, env.DB)));
      if (req.method === 'POST' && allowed && pathname === '/visit') {
        ctx.waitUntil(visit(req, env.DB, ip));
        return new Response(null, { status: 204, headers });
      }
      return json(404, { error: 'nicht gefunden' });
    } catch (e) {
      console.error(e);
      return json(500, { error: 'Fehler' });
    }
  },
};
