// Herzen: Zustand im Browser, Zaehlung beim eigenen Dienst (siehe api/)
window.fans = (() => {
  const local = location.hostname === 'localhost';
  const API = local ? 'http://localhost:8787' : document.querySelector('meta[name="fan-api"]').content;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privater Modus */ } };
  const mine = new Set(read('seydo-herzen', []));
  const buttons = new Set();
  let counts = null; // null = Dienst nicht erreichbar, dann bleiben die Herzen unsichtbar
  const fmt = new Intl.NumberFormat('de-DE');
  const count = (id) => (counts && counts[id]) || 0;

  function draw(b) {
    const id = b.dataset.song;
    const on = mine.has(id);
    b.hidden = !counts;
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', `${b.dataset.title}: ${on ? 'gefällt dir' : 'gefällt mir'}, ${fmt.format(count(id))} Herzen`);
    b.lastChild.textContent = count(id) ? fmt.format(count(id)) : '';
  }
  function drawAll() {
    for (const b of buttons) (b.isConnected ? draw(b) : buttons.delete(b));
    fans.onchange?.();
  }

  // Platz 1 bis 3 bei den Herzen, sonst 0; bei zu vielen Gleichstaenden gibt es keinen Platz
  function place(id) {
    const n = count(id);
    const all = Object.values(counts || {});
    if (!n || all.filter((c) => c >= n).length > 3) return 0;
    return all.filter((c) => c > n).length + 1;
  }

  async function toggle(b) {
    if (!counts) return;
    const id = b.dataset.song;
    const on = !mine.has(id);
    const before = count(id);
    on ? mine.add(id) : mine.delete(id);
    counts[id] = Math.max(0, before + (on ? 1 : -1));
    drawAll();
    b.classList.remove('pop');
    if (on) { void b.offsetWidth; b.classList.add('pop'); }
    let device = read('seydo-geraet', null);
    if (!device) {
      device = '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));
      save('seydo-geraet', device);
    }
    b.disabled = true;
    try {
      const res = await fetch(`${API}/like`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ song: id, device, on }) });
      if (!res.ok) throw new Error(res.status);
      counts[id] = (await res.json()).n;
      save('seydo-herzen', [...mine]);
    } catch {
      on ? mine.delete(id) : mine.add(id);
      counts[id] = before;
    }
    b.disabled = false;
    drawAll();
  }

  function button() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'heart';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.500S3 15.300 3 8.900A4.900 4.900 0 0 1 12 6.200 4.900 4.900 0 0 1 21 8.900C21 15.300 12 20.500 12 20.500z"/></svg><span></span>';
    b.onclick = () => toggle(b);
    buttons.add(b);
    return b;
  }
  const set = (b, song) => { b.dataset.song = song.id; b.dataset.title = song.title; draw(b); };

  const ready = !API ? Promise.resolve(false) : fetch(`${API}/likes`)
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((c) => { counts = c; drawAll(); return true; })
    .catch(() => false);
  if (API) fetch(`${API}/visit`, { method: 'POST' }).catch(() => {});

  const fans = { button, set, place, ready, api: API };
  return fans;
})();
