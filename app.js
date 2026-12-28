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
  const streams = (s) => (s.streams == null ? '< 1.000' : fmt.format(s.streams));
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
  $('runningTotal').textContent = fmt.format(data.totalStreams);
  $('stamp').textContent = `Spotify-Streams, Stand ${day(data.updated, { day: 'numeric', month: 'long', year: 'numeric' })}`;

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

  /* ---------- Teilen ---------- */
  const share = $('nowShare');
  let shareTimer;
  share.onclick = async () => {
    const s = songs[Math.max(active, 0)];
    const text = `${s.title} von ${s.artists.join(', ')}`;
    try {
      if (navigator.share) { await navigator.share({ title: text, text, url: link(s) }); return; }
      await navigator.clipboard.writeText(link(s));
      share.textContent = 'Link kopiert';
    } catch (e) {
      if (e.name === 'AbortError') return;
      share.textContent = 'Hat nicht geklappt';
    }
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => { share.textContent = 'Teilen'; }, 2200);
  };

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
    node.append(img);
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
  function measure() {
    step = Math.round(stage.offsetHeight * 0.72);
    journey.style.height = `${step * N + stage.offsetHeight}px`;
    wake();
  }
  const go = (i) => scrollTo({ top: journey.offsetTop + i * step, behavior: calm.matches ? 'auto' : 'smooth' });

  /* Seitlich wischen blaettert ebenfalls; senkrecht bleibt normales Scrollen */
  $('hint').onclick = () => go(1);
  let touch = null;
  let aim = 0;
  let swipedAt = -1e4;
  stage.addEventListener('touchstart', (e) => {
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    // Bei schnellem Wischen vom letzten Ziel aus weiterzaehlen, nicht von der Zwischenposition
    const now = performance.now();
    const at = now - swipedAt < 700 ? aim : Math.round((scrollY - journey.offsetTop) / step);
    if (at > N) return;
    aim = clamp(at + (dx < 0 ? 1 : -1), 0, N);
    swipedAt = now;
    go(aim);
  }, { passive: true });

  const yearOf = (s) => s.released.slice(0, 4);
  const yearButtons = new Map();
  songs.forEach((s, i) => {
    const y = yearOf(s);
    if (yearButtons.has(y)) return;
    const b = el('button', '', y);
    b.type = 'button';
    b.onclick = () => go(i + 1);
    yearButtons.set(y, b);
    $('years').append(b);
  });

  /* ---------- Aktueller Song ---------- */
  let active = -1;
  const nowHeart = window.fans.button();
  $('nowHeart').replaceWith(nowHeart);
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
      $('nowMeta').textContent = `${s.artists.join(', ')}, ${day(s.released, { month: 'long', year: 'numeric' })}`;
      $('nowLink').href = link(s);
      window.fans.set(nowHeart, s);
      $('nowLink').setAttribute('aria-label', `${s.title} auf Spotify hören`);
      box.classList.remove('swap');
    }, 160);
    setNow(s.streams || 0);
    goal($('nowGoal'), s.streams);
    yearButtons.forEach((b, y) => (y === yearOf(s) ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  }

  /* ---------- Raumfarbe: weiche Blende zwischen zwei Covern ---------- */
  const ctx = $('room').getContext('2d');
  function paint(img, alpha) {
    if (!img || !img.complete || !img.naturalWidth) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, 0, 0, 40, 40);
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

    const intro = clamp(1 - p * 1.9, 0, 1);
    $('hero').style.opacity = intro;
    $('hero').style.transform = still ? '' : `translate3d(0, ${-p * 90}px, 0) scale(${1 + p * 0.12})`;
    $('hero').style.visibility = intro ? 'visible' : 'hidden';
    $('hint').style.opacity = intro;
    $('hint').style.visibility = intro ? 'visible' : 'hidden';
    // Im Intro liegt der Tunnel hinter dem Namen
    $('tunnel').style.opacity = still ? 1 - intro : 0.55 + 0.45 * clamp(p * 1.6, 0, 1);
    const on = clamp((p - 0.45) * 2.4, 0, 1);
    $('now').style.opacity = on;
    $('now').style.visibility = on ? 'visible' : 'hidden';
    $('years').style.opacity = on;
    $('years').style.visibility = on ? 'visible' : 'hidden';
    document.querySelector('.top').classList.toggle('solid', scrollY > journey.offsetHeight - 90);
    $('running').classList.toggle('on', p > 0.6);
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

  /* ---------- Liste ---------- */
  function renderList(mode) {
    const byStreams = (a, b) => (b.streams || 0) - (a.streams || 0);
    const order = mode === 'top' ? [...songs].sort(byStreams)
      : mode === 'fans' ? [...songs].sort((a, b) => window.fans.count(b.id) - window.fans.count(a.id) || byStreams(a, b))
        : songs;
    $('list').replaceChildren(...order.map((s) => {
      const li = el('li');
      const a = el('a');
      a.href = link(s);
      a.target = '_blank';
      a.rel = 'noopener';
      const img = new Image(64, 64);
      img.loading = 'lazy';
      img.alt = '';
      if (s.cover) img.src = s.cover;
      const name = el('span');
      name.append(el('strong', '', s.title), el('small', '', s.artists.join(', ')));
      const num = el('span', 'num', streams(s));
      num.setAttribute('aria-label', `${streams(s)} Streams`);
      a.append(img, name, el('span', 'date', day(s.released, { month: 'short', year: 'numeric' })), num);
      const heart = window.fans.button();
      li.append(a, heart);
      window.fans.set(heart, s);
      return li;
    }));
  }
  document.querySelectorAll('[data-sort]').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('[data-sort]').forEach((o) => o.setAttribute('aria-pressed', o === b));
      renderList(b.dataset.sort);
    };
  });
  renderList('new');
  window.fans.ready.then((ok) => { document.querySelector('[data-sort=fans]').hidden = !ok; });
  history.scrollRestoration = 'manual';
  measure();
  if (location.hash === '#songs') $('songs').scrollIntoView();
})();
