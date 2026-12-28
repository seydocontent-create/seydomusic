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
      form.elements.name.focus();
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
    setTimeout(() => { copy.textContent = 'Kopieren'; }, 2500);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    if (f._gotcha) return;
    const endpoint = form.dataset.endpoint;

    if (!endpoint) {
      const body = `${f.message}\n\n${f.name}\n${f.email}`;
      location.href = `mailto:${MAIL}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(body)}`;
      status.textContent = `Dein Mailprogramm öffnet sich mit der fertigen Nachricht, dort noch auf Senden drücken. Falls nichts passiert, schreib direkt an ${MAIL}.`;
      return;
    }

    send.disabled = true;
    status.textContent = 'Wird gesendet …';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(f),
      });
      if (!res.ok) throw new Error(res.status);
      form.reset();
      status.textContent = 'Danke, deine Nachricht ist raus.';
    } catch {
      status.textContent = `Das hat nicht geklappt. Schreib bitte direkt an ${MAIL}.`;
    } finally {
      send.disabled = false;
    }
  });
})();
