(() => {
  // Aktuelle Streams, auf 100.000 abgerundet
  fetch('data/songs.json').then((r) => r.json()).then((d) => {
    if (d.totalStreams > 1e6) document.getElementById('streams').textContent = (Math.floor(d.totalStreams / 1e5) / 10).toLocaleString('de-DE');
  }).catch(() => {});

  const SPUREN = 'Am besten lädst du die einzelnen Vocal-Spuren und die Beat-Spur hoch, zum Beispiel bei Google Drive oder Dropbox, und fügst hier den Link ein. Eine Demo geht auch.';
  const MIX = 'Am besten lädst du deinen fertigen Mix hoch, zum Beispiel bei Google Drive oder Dropbox, und fügst hier den Link ein.';
  const PAKETE = { mixmaster: ['Mixing und Mastering', '179,99 €', SPUREN], mix: ['Mixing', '149,99 €', SPUREN], master: ['Mastering', '39,99 €', MIX] };
  const api = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:8787' : document.querySelector('meta[name=fan-api]').content;
  const form = document.getElementById('requestForm');
  const status = document.getElementById('requestStatus');
  const send = form.querySelector('.send');

  const dialog = document.getElementById('request');
  let paket;

  // Ein Fenster fuer alle Angebote: Titel und Preis kommen vom angeklickten Knopf
  document.querySelectorAll('[data-paket]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      paket = PAKETE[a.dataset.paket];
      document.getElementById('requestTitle').textContent = paket[0];
      document.getElementById('requestPrice').textContent = `${paket[1]} pro Song.`;
      document.getElementById('linkTip').textContent = paket[2];
      status.textContent = '';
      dialog.showModal();
      dialog.scrollTop = 0;
      if (matchMedia('(hover: hover)').matches) form.elements.name.focus({ preventScroll: true });
    });
  });
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  // Klick neben das Fenster schliesst; der Text bleibt erhalten
  dialog.addEventListener('pointerdown', (e) => {
    if (e.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    if (f._gotcha) return;
    const message = `Anfrage: ${paket[0]} (${paket[1]})\n${f.link.trim() ? `Link: ${f.link.trim()}\n` : ''}\n${f.message}`;
    send.disabled = true;
    status.textContent = 'Wird gesendet …';
    try {
      const res = await fetch(`${api}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: f.name, email: f.email, message }),
      });
      if (!res.ok) throw new Error(res.status);
      form.reset();
      status.textContent = 'Danke, deine Anfrage ist angekommen. Ich melde mich per E-Mail bei dir.';
    } catch (err) {
      status.textContent = err.message === '429' ? 'Das waren viele Nachrichten auf einmal. Versuch es in einer Minute nochmal.' : 'Das hat nicht geklappt, dein Text ist noch da. Versuch es nochmal oder schreib an seydomusic@gmail.com.';
    } finally {
      send.disabled = false;
    }
  });
})();
