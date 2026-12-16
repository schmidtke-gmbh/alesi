(() => {
  'use strict';
  const form = document.querySelector('#anfrage');
  const submit = form.querySelector('[type=submit]');
  // Nur bekannte Quellen speichern, keine freien URL-Parameter oder Nutzerkennungen.
  const source = (new URLSearchParams(location.search).get('utm_source') || '').toLowerCase();
  const sources = ['manychat', 'instagram', 'facebook', 'youtube', 'newsletter', 'podcast', 'website'];
  form.elements.quelle.value = sources.includes(source) ? source : 'direkt';

  form.addEventListener('submit', event => {
    if (submit.disabled) {
      event.preventDefault();
      return;
    }
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
  });
  window.addEventListener('pageshow', () => {
    submit.disabled = false;
    submit.removeAttribute('aria-busy');
  });

  const dialog = document.querySelector('#preview');
  const pages = Array.from(dialog.querySelectorAll('.page img'));
  const title = dialog.querySelector('#sheetTitle');
  let current = 0;

  function show(index) {
    current = (index + pages.length) % pages.length;
    pages.forEach((image, i) => { image.hidden = i !== current; });
    title.textContent = pages[current].dataset.label;
  }

  document.querySelectorAll('[data-preview]').forEach(link => {
    link.addEventListener('click', event => {
      if (!dialog.showModal || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      show(1);
      dialog.showModal();
      dialog.scrollTop = 0;
    });
  });
  dialog.querySelector('#prev').addEventListener('click', () => show(current - 1));
  dialog.querySelector('#next').addEventListener('click', () => show(current + 1));
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.querySelector('a[href="#anfrage"]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') show(current + 1);
    if (event.key === 'ArrowLeft') show(current - 1);
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });

  const sheet = dialog.querySelector('.page');
  let start;
  sheet.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, {passive: true});
  sheet.addEventListener('touchend', event => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(current + (dx < 0 ? 1 : -1));
    start = null;
  }, {passive: true});
})();
