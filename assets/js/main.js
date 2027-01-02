/* ==========================================================================
   NS SMART — main.js
   Small site-wide helpers:
     1. The year in the footer
     2. The contact bar on phones
     3. Gallery filters on Our Work
     4. The image viewer (lightbox) on Our Work
     5. Pop-ups (the privacy notice on Homes)
   ========================================================================== */
(() => {
  /* --- 1. Footer year ------------------------------------------------- */
  document.querySelectorAll('[data-year]').forEach(el => {
    el.textContent = new Date().getFullYear();
  });

  /* --- 2. Contact bar (phones) -------------------------------------------
     Hides while the enquiry planner is on screen or the keyboard is open.
     The menu, pop-ups and photo viewer hide it in components.css. */
  const contactBar = document.querySelector('[data-contact-bar]');
  if (contactBar) {
    const reasons = { planner: false, typing: false, keyboard: false };
    const hideWhile = (reason, on) => {
      reasons[reason] = on;
      contactBar.classList.toggle('is-hidden', Object.values(reasons).some(Boolean));
    };

    const planner = document.querySelector('[data-planner]');
    if (planner && 'IntersectionObserver' in window) {
      new IntersectionObserver(entries => hideWhile('planner', entries.at(-1).isIntersecting)).observe(planner);
    }

    const isTextField = el => Boolean(el?.matches?.('textarea, input:not([type="radio"], [type="checkbox"], [type="button"], [type="submit"])'));
    document.addEventListener('focusin', event => hideWhile('typing', isTextField(event.target)));
    document.addEventListener('focusout', () => hideWhile('typing', false));

    // The keyboard makes the visible part of the page much shorter
    const view = window.visualViewport;
    view?.addEventListener('resize', () => hideWhile('keyboard', window.innerHeight - view.height * view.scale > 150));
  }

  /* --- 3. Gallery filters (Our Work) -------------------------------------
     The chips above the gallery show one project's photos at a time.
     Each photo's data-project must match a chip's data-filter.
     "See all photos" links on the project rows (data-filter-link) pick
     that project's chip and scroll down to the gallery. */
  const gallery = document.querySelector('[data-gallery]');
  const chips = document.querySelectorAll('[data-gallery-filters] [data-filter]');
  const galleryItems = gallery ? Array.from(gallery.querySelectorAll('.gallery__item')) : [];

  function filterGallery(project) {
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.filter === project)));
    galleryItems.forEach(item => {
      const show = project === 'all' || item.dataset.project === project;
      item.hidden = !show;
      item.classList.toggle('is-shown', show);
    });
  }
  chips.forEach(chip => chip.addEventListener('click', () => filterGallery(chip.dataset.filter)));
  document.querySelectorAll('[data-filter-link]').forEach(link => {
    link.addEventListener('click', () => filterGallery(link.dataset.filterLink));
  });

  /* --- 4. Image viewer (lightbox) ------------------------------------------
     Click a gallery photo to see it large. Move with the arrow buttons,
     the left/right keys, or a swipe on a phone. Only the photos the filter
     is showing are included. Close with the button, Escape, or a click on
     the background. */
  const lightbox = document.querySelector('[data-lightbox-modal]');
  if (lightbox && galleryItems.length) {
    const image = lightbox.querySelector('[data-lightbox-image]');
    const caption = lightbox.querySelector('[data-lightbox-caption]');
    const closeButton = lightbox.querySelector('[data-lightbox-close]');
    const prevButton = lightbox.querySelector('[data-lightbox-prev]');
    const nextButton = lightbox.querySelector('[data-lightbox-next]');
    const controls = [closeButton, prevButton, nextButton].filter(Boolean);
    let visible = [];
    let index = 0;
    let lastTrigger = null;

    const showPhoto = i => {
      index = (i + visible.length) % visible.length;
      const photo = visible[index].querySelector('img');
      image.src = photo.currentSrc || photo.src;
      image.alt = photo.alt;
      if (caption) caption.textContent = photo.alt + '  ·  ' + (index + 1) + ' of ' + visible.length;
    };
    const open = item => {
      visible = galleryItems.filter(el => !el.hidden);
      lastTrigger = item;
      showPhoto(visible.indexOf(item));
      lightbox.classList.add('is-open');
      lightbox.setAttribute('aria-hidden', 'false');
      document.body.classList.add('no-scroll');
      closeButton?.focus();
    };
    const close = () => {
      lightbox.classList.remove('is-open');
      lightbox.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('no-scroll');
      lastTrigger?.focus();
    };

    galleryItems.forEach(item => item.addEventListener('click', () => open(item)));
    closeButton?.addEventListener('click', close);
    prevButton?.addEventListener('click', () => showPhoto(index - 1));
    nextButton?.addEventListener('click', () => showPhoto(index + 1));
    lightbox.addEventListener('click', event => { if (event.target === lightbox) close(); });

    document.addEventListener('keydown', event => {
      if (!lightbox.classList.contains('is-open')) return;
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowLeft') showPhoto(index - 1);
      if (event.key === 'ArrowRight') showPhoto(index + 1);
      if (event.key === 'Tab') {                        // keep focus inside the viewer
        event.preventDefault();
        const at = controls.indexOf(document.activeElement);
        controls[(at + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
      }
    });

    // Swipe left/right on phones
    let startX = null;
    lightbox.addEventListener('pointerdown', event => { if (event.pointerType === 'touch') startX = event.clientX; });
    lightbox.addEventListener('pointerup', event => {
      if (startX === null) return;
      const dx = event.clientX - startX;
      startX = null;
      if (Math.abs(dx) > 50) showPhoto(index + (dx < 0 ? 1 : -1));
    });
  }

  /* --- 5. Pop-ups -----------------------------------------------------------
     A button with data-dialog-open="privacy" opens <dialog id="privacy">.
     Close with its Close button, Escape, or a click outside it. Focus then
     goes back to the button that opened it. */
  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-dialog-open]');
    if (opener) {
      const dialog = document.getElementById(opener.dataset.dialogOpen);
      dialog.addEventListener('close', () => opener.focus({ preventScroll: true }), { once: true });
      dialog.showModal();
      dialog.scrollTop = 0;
      return;
    }
    const dialog = event.target.closest('dialog[open]');
    if (!dialog) return;
    const box = dialog.getBoundingClientRect();
    const outside = event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
    if (outside || event.target.closest('[data-dialog-close]')) dialog.close();
  });
})();
