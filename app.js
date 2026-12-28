(async () => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const fmt = new Intl.NumberFormat('de-DE');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const link = (s) => `https://open.spotify.com/track/${s.id}`;
  const day = (iso, opt) => new Date(iso).toLocaleDateString('de-DE', opt);

  let data;
  try {
    const res = await fetch('data/songs.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch {
    $('total').textContent = 'Zahlen gerade nicht erreichbar';
    return;
  }
  const songs = data.songs;
  const N = songs.length;

  /* ---------- Zahlenrolle ---------- */
  function odometer(root, maxValue) {
    const len = String(maxValue).length;
    const cells = [];
    const face = el('span');
    face.style.display = 'contents';
    face.setAttribute('aria-hidden', 'true');
    for (let i = len - 1; i >= 0; i--) {
      const d = el('span', 'd off');
      const strip = el('i');
      for (let n = 0; n < 10; n++) strip.append(el('b', '', n));
      strip.style.transitionDelay = `${(len - 1 - i) * 35}ms`;
      d.append(strip);
      face.append(d);
      cells.push({ node: d, strip, pos: i });
      if (i && i % 3 === 0) {
        const s = el('span', 's off', '.');
        face.append(s);
        cells.push({ node: s, pos: i });
      }
    }
    root.append(face);
    root.setAttribute('role', 'text');
    return (value) => {
      const str = String(value);
      root.setAttribute('aria-label', fmt.format(value));
      for (const c of cells) {
        c.node.classList.toggle('off', c.pos >= str.length);
        if (c.strip) c.strip.style.transform = `translateY(${-10 * Number(str[str.length - 1 - c.pos] ?? 0)}%)`;
      }
    };
  }
  const setTotal = odometer($('total'), data.totalStreams);
  const setNow = odometer($('nowStreams'), Math.max(...songs.map((s) => s.streams || 0)));
  setTotal(0);
  setTimeout(() => setTotal(data.totalStreams), 250);

  /* ---------- Meilensteine: naechste runde Zahl ---------- */
  function goal(node, value) {
    if (!value) { node.replaceChildren(); return; }
    const unit = 10 ** Math.max(3, String(value).length - 1);
    const next = (Math.floor(value / unit) + 1) * unit;
    const bar = el('span', 'bar');
    bar.append(el('i'));
    bar.firstChild.style.transform = `scaleX(${(value % unit) / unit})`;
    node.replaceChildren(bar, `noch ${fmt.format(next - value)} bis ${next >= 1e6 && next % 1e6 === 0 ? (next === 1e6 ? '1 Million' : `${next / 1e6} Millionen`) : fmt.format(next)}`);
  }
  goal($('totalGoal'), data.totalStreams);

  /* ---------- Neuester Song ---------- */
  const newest = songs[0];
  $('latest').href = link(newest);
  $('latestTitle').textContent = newest.title;
  if (newest.cover) $('latestCover').src = newest.cover;
  $('latest').hidden = false;

  /* ---------- Bilder erst laden, wenn sie in die Naehe kommen ---------- */
  const portrait = new Image();
  portrait.src = 'assets/seydo.jpg';
  const covers = songs.map((s, i) => {
    const node = el('a', 'cover');
    node.href = link(s);
    node.target = '_blank';
    node.rel = 'noopener';
    node.tabIndex = -1;
    const img = new Image();
    img.alt = '';
    const tap = el('span', 'tap');
    tap.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 3v18L21 12z"/></svg><span class="for-touch">Zum Anhören antippen</span><span class="for-mouse">Zum Anhören anklicken</span>';
    node.append(img, tap);
    $('tunnel').append(node);
    return { node, img, src: s.cover, side: i % 2 ? -1 : 1, loaded: false };
  });
  const load = (i) => {
    const c = covers[i];
    if (c && !c.loaded && c.src) { c.loaded = true; c.img.onload = wake; c.img.src = c.src; }
  };

  /* ---------- Strecke ---------- */
  const journey = $('start');
  const stage = journey.querySelector('.stage');
  let step = 1;
  // Rastpunkte: Startseite und jeder Song. Der Browser haelt beim Wischen an jedem an.
  const stops = [null, ...songs].map(() => el('i', 'stop'));
  journey.append(...stops);
  function measure() {
    document.documentElement.style.setProperty('--vw', `${document.documentElement.clientWidth}px`); // ohne Rollbalken
    step = stage.offsetHeight; // ein Wisch = ein Song
    journey.style.height = `${step * N + stage.offsetHeight}px`;
    stops.forEach((n, i) => { n.style.top = `${i * step}px`; });
    wake();
  }
  // 0 = Startseite, 1 bis N = Songs
  const go = (i) => scrollTo({ top: journey.offsetTop + i * step, behavior: calm.matches ? 'auto' : 'smooth' });
  let aim = 0;
  let turnedAt = -1e4;
  function turn(dir) {
    // Bei schnellem Blaettern vom letzten Ziel aus weiterzaehlen, nicht von der Zwischenposition
    const now = performance.now();
    const at = now - turnedAt < 700 ? aim : Math.round((scrollY - journey.offsetTop) / step);
    aim = clamp(at + dir, 0, N);
    turnedAt = now;
    go(aim);
  }
  $('hint').onclick = () => go(1);

  /* ---------- Song-Uebersicht ---------- */
  const list = $('songList');
  const rows = songs.map((s, i) => {
    const li = el('li');
    const b = el('button');
    b.type = 'button';
    const img = new Image();
    img.loading = 'lazy';
    img.alt = '';
    img.width = img.height = 52;
    if (s.cover) img.src = s.cover;
    const text = el('span', 'row-text');
    text.append(el('strong', '', s.title), el('small', '', `${fmt.format(s.streams || 0)} Streams`));
    b.append(img, text);
    b.onclick = () => jump(i + 1);
    li.append(b);
    return { li, i, streams: s.streams || 0 };
  });
  function sortRows(key) {
    list.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sort === key));
    $('songRows').replaceChildren(...[...rows].sort((a, b) => (key === 'top' && b.streams - a.streams) || a.i - b.i).map((r) => r.li));
  }
  // Direkt hinspringen, ohne an allen Songs vorbeizufliegen
  function jump(i) {
    list.close();
    p = i;
    scrollTo({ top: journey.offsetTop + i * step, behavior: 'instant' });
    wake();
  }
  sortRows('new');
  list.querySelectorAll('[data-sort]').forEach((b) => { b.onclick = () => { sortRows(b.dataset.sort); list.scrollTop = 0; }; });
  list.querySelector('.close').onclick = () => list.close();
  $('goHome').onclick = () => jump(0);
  list.addEventListener('pointerdown', (e) => {
    if (e.target !== list) return;
    const b = list.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) list.close();
  });
  $('openSongs').hidden = false;
  $('openSongs').onclick = () => { list.showModal(); list.scrollTop = 0; };

  /* Seitlich wischen blaettert ebenfalls; senkrecht rastet der Browser selbst ein */
  let touch = null;
  stage.addEventListener('touchstart', (e) => {
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    turn(dx < 0 ? 1 : -1);
  }, { passive: true });

  /* Mausrad und Trackpad: eine Bewegung = ein Song, Nachlauf wird ignoriert */
  let wheelT = -1e4;
  let wheelD = 0;
  let wheelTurn = -1e4;
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const d = e.deltaMode ? raw * 30 : raw;
    const now = performance.now();
    const fresh = now - wheelT > 140 || Math.abs(d) > Math.abs(wheelD) * 1.6 + 4 || d * wheelD < 0;
    wheelT = now;
    wheelD = d;
    if (Math.abs(d) < 3 || now - wheelTurn < 420) return;
    if (!fresh && !(now - wheelTurn > 750 && Math.abs(d) >= 40)) return;
    wheelTurn = now;
    turn(Math.sign(d));
  }, { passive: false });

  /* ---------- Einrasten: Cover federt, Handy tickt ---------- */
  let tick = () => {};
  if (navigator.vibrate) {
    tick = () => { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(14); };
  } else if (matchMedia('(pointer: coarse)').matches) {
    // iPhone kennt kein vibrate; ein unsichtbarer Schalter loest dort je nach iOS-Version einen Tick aus
    const label = el('label');
    const box = el('input');
    box.type = 'checkbox';
    box.setAttribute('switch', '');
    label.append(box);
    label.style.display = 'none';
    document.head.append(label);
    tick = () => label.click();
  }
  let landed = 0;
  function land(i) {
    if (i === landed) return;
    landed = i;
    tick();
    if (!i) return;
    const { node } = covers[i - 1];
    node.classList.remove('lock');
    void node.offsetWidth;
    node.classList.add('lock');
  }

  /* ---------- Aktueller Song ---------- */
  let active = -1;
  const nowHeart = window.fans.button();
  $('nowHeart').replaceWith(nowHeart);
  function meta(s) {
    const place = window.fans.place(s.id);
    $('nowMeta').replaceChildren(`${s.artists.join(', ')}, ${day(s.released, { month: 'long', year: 'numeric' })}`);
    if (place) $('nowMeta').append(el('b', '', `Fan-Favorit Nr. ${place}`));
  }
  window.fans.onchange = () => { if (active >= 0) meta(songs[active]); };
  let swapTimer;
  function setActive(i) {
    if (i === active) return;
    active = i;
    const s = songs[i];
    const box = document.querySelector('.now-song');
    box.classList.add('swap');
    clearTimeout(swapTimer);
    swapTimer = setTimeout(() => {
      $('nowTitle').textContent = s.title;
      meta(s);
      $('nowLink').href = link(s);
      window.fans.set(nowHeart, s);
      $('nowLink').setAttribute('aria-label', `${s.title} auf Spotify hören`);
      box.classList.remove('swap');
    }, 160);
    setNow(s.streams || 0);
    goal($('nowGoal'), s.streams);
  }

  /* ---------- Raumfarbe: weiche Blende zwischen zwei Covern ---------- */
  const ctx = $('room').getContext('2d', { willReadFrequently: true });
  const mix = document.createElement('canvas');
  mix.width = mix.height = 40;
  const raw = mix.getContext('2d');
  const dark = ctx.createLinearGradient(0, 0, 0, 40);
  for (const [at, a] of [[0, .74], [.2, .66], [.35, .42], [.5, .45], [.66, .72], [1, .86]]) dark.addColorStop(at, `rgb(13 12 12 / ${a})`);
  function paint(img, alpha) {
    if (!img || !img.complete || !img.naturalWidth) return;
    raw.globalAlpha = alpha;
    raw.drawImage(img, 0, 0, 40, 40);
  }
  function show() {
    ctx.drawImage(mix, 0, 0);
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 40, 40);
  }
  // Durchschnittsfarbe fuer Browser, die ihre Leisten einfarbig fuellen
  let edge = '';
  function tint() {
    const px = ctx.getImageData(0, 0, 40, 40).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += px[i + k];
    const color = `rgb(${sum.map((v) => Math.round((v / 1600) * 0.8)).join(' ')})`;
    if (color === edge) return;
    edge = color;
    document.documentElement.style.setProperty('--edge', color);
    document.querySelector('meta[name=theme-color]').content = color;
  }
  const imageAt = (i) => (i === 0 ? portrait : covers[i - 1]?.img);

  /* ---------- Bild fuer Bild ---------- */
  let p = 0;
  let mx = 0, my = 0, tx = 0, ty = 0;
  let raf = 0;
  let last = 0;
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function frame(t) {
    raf = 0;
    const ease = 1 - Math.exp(-Math.min(64, Math.max(8, t - last)) / 110);
    last = t;
    const at = clamp((scrollY - journey.offsetTop) / step, 0, N);
    // Jedes Cover bleibt kurz vorn stehen, ohne das Scrollen selbst anzufassen
    const f = clamp((at % 1 - 0.18) / 0.64, 0, 1);
    const target = Math.floor(at) + f * f * (3 - 2 * f);
    const still = calm.matches;
    p = still ? Math.round(target) : p + (target - p) * ease;
    if (Math.abs(target - p) < 0.0008) p = target;
    tx += (mx - tx) * ease * 0.6;
    ty += (my - ty) * ease * 0.6;

    const wide = innerWidth > 760;
    const size = covers[0].node.offsetWidth;
    covers.forEach((c, i) => {
      const d = i + 1 - p; // 0 = vorn, positiv = noch vor uns
      const show = still ? Math.abs(d) < 0.5 : d > -1 && d < 5.5;
      c.node.style.visibility = show ? 'visible' : 'hidden';
      if (d > -3 && d < 7) load(i);
      if (!show) return;
      const away = Math.max(d, 0);
      const past = Math.max(-d, 0);
      const spread = Math.min(away, 1) * size * (wide ? 0.95 : 0.52) + Math.max(away - 1, 0) * size * 0.34;
      const x = c.side * (spread - past * size * 1.5);
      const y = -away * size * 0.1 + past * size * 0.12;
      const z = -away * 480 + past * 620;
      const ry = c.side * (-Math.min(away, 1) * 24 - past * 38) + tx * 7;
      c.node.style.transform = `translate3d(${x}px, ${y}px, ${z}px) rotateY(${ry}deg) rotateX(${-ty * 6}deg)`;
      c.node.style.opacity = clamp(past ? 1 - past * 1.35 : 5.5 - away, 0, 1);
      c.node.style.setProperty('--dim', clamp(away * 0.2, 0, 0.75));
      c.node.style.zIndex = 100 - i;
      c.node.style.pointerEvents = Math.abs(d) < 0.5 ? 'auto' : 'none';
    });

    const lo = Math.floor(p);
    paint(imageAt(lo), 1);
    if (p > lo) paint(imageAt(lo + 1), p - lo);
    show();

    const intro = clamp(1 - p * 1.9, 0, 1);
    $('hero').style.opacity = intro;
    $('hero').style.transform = still ? '' : `translate3d(0, ${-p * 90}px, 0) scale(${1 + p * 0.12})`;
    $('hero').style.visibility = intro ? 'visible' : 'hidden';
    $('hint').style.opacity = intro;
    $('hint').style.visibility = intro ? 'visible' : 'hidden';
    // Im Intro liegt der Tunnel hinter dem Namen, auf dem Handy hochkant leiser
    const back = !wide && innerHeight > innerWidth ? 0.26 : 0.55;
    $('tunnel').style.opacity = still ? 1 - intro : back + (1 - back) * clamp(p * 1.6, 0, 1);
    const on = clamp((p - 0.45) * 2.4, 0, 1);
    $('now').style.opacity = on;
    $('now').style.visibility = on ? 'visible' : 'hidden';
    // Hinweis nur, wenn ein Cover vorn steht
    const rest = on * clamp(1 - Math.abs(p - Math.round(p)) * 6, 0, 1);
    covers.forEach((c, i) => c.node.style.setProperty('--tap', i + 1 === Math.round(p) ? rest : 0));
    $('nowLink').style.visibility = rest ? 'visible' : 'hidden';
    if (p === target) tint();
    const near = Math.round(at);
    if (Math.abs(at - near) < 0.05 && Math.abs(p - near) < 0.1) land(near);
    if (p > 0.4) setActive(clamp(Math.round(p) - 1, 0, N - 1));

    if (p !== target || Math.abs(mx - tx) > 0.002 || Math.abs(my - ty) > 0.002) raf = requestAnimationFrame(frame);
  }

  portrait.onload = wake;
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', measure);
  if (matchMedia('(hover: hover)').matches && !calm.matches) {
    addEventListener('pointermove', (e) => {
      mx = (e.clientX / innerWidth) * 2 - 1;
      my = (e.clientY / innerHeight) * 2 - 1;
      wake();
    }, { passive: true });
  }

  history.scrollRestoration = 'manual';
  measure();
  document.documentElement.classList.add('snap');
})();
