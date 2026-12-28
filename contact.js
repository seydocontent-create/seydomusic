(() => {
  const MAIL = 'seydomusic@gmail.com';
  const dialog = document.getElementById('contact');
  const form = document.getElementById('contactForm');
  const status = document.getElementById('contactStatus');
  const send = form.querySelector('.send');

  document.querySelectorAll('[data-contact]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      status.textContent = '';
      dialog.showModal();
      if (matchMedia('(hover: hover)').matches) form.elements.name.focus();
    });
  });
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  // Klick neben das Fenster schliesst; der Text bleibt erhalten
  dialog.addEventListener('pointerdown', (e) => {
    if (e.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
  });

  const copy = document.getElementById('copyMail');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(MAIL);
      copy.textContent = 'Kopiert';
    } catch {
      copy.textContent = 'Bitte von Hand kopieren';
    }
    setTimeout(() => { copy.textContent = 'Adresse kopieren'; }, 2500);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    if (f._gotcha) return;
    send.disabled = true;
    status.textContent = 'Wird gesendet …';
    try {
      const res = await fetch(`${window.fans.api}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(f),
      });
      if (!res.ok) throw new Error(res.status);
      form.reset();
      status.textContent = 'Danke, deine Nachricht ist bei mir angekommen.';
    } catch (err) {
      status.textContent = err.message === '429' ? 'Das waren viele Nachrichten auf einmal. Versuch es in einer Minute nochmal.' : 'Das hat nicht geklappt, dein Text ist noch da. Versuch es nochmal oder schreib mir unten direkt.';
    } finally {
      send.disabled = false;
    }
  });
})();
