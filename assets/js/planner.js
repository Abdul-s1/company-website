/* ==========================================================================
   NS SMART — planner.js   (only loaded by home-renovations.html)
   The guided enquiry on the Homes page: one question at a time, then the
   visitor's contact details, then it is sent to the NS Smart Google Sheet.

   TO CHANGE an area, a question, an option or a reply, edit SETTINGS below.
   Nothing under "The workings" needs to change for that.
   ========================================================================== */

const SETTINGS = {

  /* Where enquiries are saved: the Google Apps Script web app address.
     It must end in /exec (not /dev). While it is empty, nothing can be sent. */
  enquiryUrl: 'https://script.google.com/macros/s/AKfycbzYckX9FUX3egzwPI7qqLM7vZZBAkIWPvBTnsqMd0mG4ffsjeM8-2cd3fYujCi5Un-u/exec',
  timeoutSeconds: 20,            // how long to wait before offering WhatsApp instead

  whatsappNumber: '27678027070', // country code first, no + or spaces

  /* --- Step 1 and 2: areas ---------------------------------------------
     name  = the block in step 1
     parts = the blocks in step 2
     reply = which of the replies below to show (yes, selected or other) */
  areaQuestion: 'Do we renovate in your area?',
  areaHelper: 'Choose your area to find out.',
  areas: [
    { name: 'Cape Town', reply: 'yes',
      parts: ['Atlantic Seaboard', 'City Bowl', 'Southern Suburbs', 'Northern Suburbs'] },
    { name: 'Paarl', reply: 'selected',
      parts: ['Paarl Central', 'Northern Paarl', 'Southern Paarl', 'Estates and farms'] },
    { name: 'Stellenbosch', reply: 'selected',
      parts: ['Stellenbosch Central', 'Surrounding suburbs', 'Estates and winelands', 'Somerset West side'] },
  ],
  otherArea: 'Somewhere else',
  partQuestion: 'Which part of {area}?',
  notListedLink: "My area isn't listed",
  typedQuestion: 'Which town or suburb?',

  /* Shown at the top of step 3. The first text is bold. */
  areaReplies: {
    // "the" suits the Cape Town names: the City Bowl, the Southern Suburbs…
    yes: ['Yes, we work in the {part}.', 'Now tell us about your project.'],
    selected: ['We take on selected projects in {area}.', "Tell us about yours and we'll confirm."],
    other: ["Let's see if we can help.", 'Tell us about your project and a director will confirm.'],
  },

  /* --- Step 3 and 4: projects and their scope ---------------------------
     icon  = one of the drawings at the top of home-renovations.html
     photo = one of the photos listed further down (computers only) */
  projectQuestion: 'What would you like to renovate?',
  projectHelper: 'Choose one or more.',
  projects: [
    { name: 'Bathroom', icon: 'icon-bathroom', photo: 'bathroom',
      scopes: ['Full renovation', 'New fittings', 'Retiling', 'Not sure yet'] },
    { name: 'Kitchen', icon: 'icon-kitchen', photo: 'bathroom',   // until there is a kitchen photo
      scopes: ['Full renovation', 'New cupboards', 'New tops and tiling', 'Not sure yet'] },
    { name: 'Bedroom or living area', icon: 'icon-room', photo: 'rooms',
      scopes: ['Built-in cupboards', 'Ceilings', 'Feature walls and finishes', 'Not sure yet'] },
    { name: 'Outdoor area', icon: 'icon-outdoor', photo: 'outdoor',
      scopes: ['Deck', 'Outdoor kitchen', 'Tiling and finishes', 'Not sure yet'] },
  ],
  scopeQuestion: 'What do you have in mind?',
  severalScopes: ['Full renovation', 'Update the finishes', 'A mix of both', 'Not sure yet'],

  /* --- Step 5: type of home. The reply shows at the top of step 6. ------ */
  homeQuestion: 'What type of home is it?',
  homes: [
    { name: 'House', reply: "We'll plan access, rubble and working hours around your household." },
    { name: 'Apartment', reply: "Trustees often need to approve the work first. We're used to noise limits and neighbours from our hotel projects." },
    { name: 'Townhouse or estate', reply: "Your estate may have contractor rules. We'll check them with you before we plan the work." },
    { name: 'Rental or holiday home', reply: "We'll plan the work around your tenants or bookings." },
  ],

  /* --- Step 6: timing. "summary" is the line on the summary card. ------- */
  timingQuestion: 'When would you like to start?',
  timings: [
    { name: 'As soon as possible', summary: 'Starting as soon as possible' },
    { name: 'In 1 to 3 months', summary: 'Starting in 1 to 3 months' },
    { name: 'In 3 to 6 months', summary: 'Starting in 3 to 6 months' },
    { name: 'Just planning', summary: 'Just planning' },
  ],

  /* --- The progress bar's words. {n} and {total} are filled in. ---------- */
  progress: {
    question: 'Question {n} of {total}',
    lastQuestion: 'Last question',
    contact: 'Almost done',
    sent: 'All done',
  },

  /* --- Photos beside the questions (computers only) ---------------------
     Replace the files in assets/images/featured/ to change them. If a photo
     shows something different, update its description and caption here.
     The "start" photo is also written in home-renovations.html. */
  photos: {
    start: { src: 'assets/images/featured/homes-hero.webp', caption: 'Hotel bathroom by NS Smart',
      alt: 'Renovated hotel bathroom with a corner spa bath, glass screen and vanity' },
    bathroom: { src: 'assets/images/featured/homes-bathroom.webp', caption: 'Hotel bathroom by NS Smart',
      alt: 'Bathroom vanity with a stone top and fitted cupboards' },
    rooms: { src: 'assets/images/featured/homes-rooms.webp', caption: 'Hotel project by NS Smart',
      alt: 'Timber slat feature wall with pendant lights' },
    outdoor: { src: 'assets/images/featured/homes-outdoor.webp', caption: 'Hotel project by NS Smart',
      alt: 'Wide hardwood deck steps up to a spa, with Lion\'s Head behind' },
  },
};


/* ==========================================================================
   The workings
     1. Answers and memory      4. Contact details, sending and the reply
     2. Moving between steps    5. Page buttons and the fixed phone button
     3. Drawing each step
   ========================================================================== */
(() => {
  const planner = document.querySelector('[data-planner]');
  if (!planner) return;
  const stage = planner.querySelector('[data-planner-stage]');
  const announcer = planner.querySelector('[data-planner-announcer]');
  const photo = planner.querySelector('[data-planner-photo]');
  const photoCaption = planner.querySelector('[data-planner-caption]');
  const fixedButton = document.querySelector('[data-planner-float]');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* --- 1. Answers and memory --------------------------------------------
     Project answers are kept for this browser tab so a refresh doesn't lose
     them. Names, numbers, emails and notes are never stored. */
  const STEPS = ['area', 'part', 'project', 'scope', 'home', 'timing', 'contact'];
  const MEMORY = 'ns-smart-planner';
  const blankAnswers = () => ({
    area: '', part: '', typed: false, project: [], scope: '', home: '', timing: '',
    done: {},          // steps the visitor has confirmed (a page button only pre-selects)
    step: 'area', id: '',
  });
  const blankContact = () => ({ name: '', phone: '', email: '', message: '', website: '' });

  let answers = blankAnswers();
  let contact = blankContact();
  let walking = false;     // true after "Edit": visit every step again in order
  let sending = false;
  let answering = 0;       // the short pause that shows a clicked block as chosen
  let barWidth = 0;        // where the progress bar is now, so it can glide on
  let lastTicked = '';     // the project ticked most recently: its photo is shown
  let sentTo = null;       // { name, link } once an enquiry has been sent

  try { answers = { ...answers, ...JSON.parse(sessionStorage.getItem(MEMORY)) }; } catch (e) { /* start fresh */ }
  const remember = () => { try { sessionStorage.setItem(MEMORY, JSON.stringify(answers)); } catch (e) { /* private mode */ } };

  const areaInfo = () => SETTINGS.areas.find(a => a.name === answers.area);
  const mustType = () => answers.area === SETTINGS.otherArea || answers.typed;
  const firstOpenStep = () => STEPS.find(s => s === 'contact' || !answers.done[s]);
  const hasStarted = () => Boolean(answers.done.area);

  if (!STEPS.includes(answers.step) || STEPS.indexOf(answers.step) > STEPS.indexOf(firstOpenStep())) answers.step = firstOpenStep();

  /* --- 2. Moving between steps ------------------------------------------ */
  function goTo(step, back = STEPS.indexOf(step) < STEPS.indexOf(answers.step)) {
    clearTimeout(answering);
    const leaving = captureStep();
    answers.step = step;
    if (step === 'contact') walking = false;
    remember();
    draw();
    slide(leaving, back && !sentTo);
    bringIntoView();
    const heading = stage.querySelector('[data-focus]');
    heading?.focus({ preventScroll: true });
    const reply = stage.querySelector('[data-reply]');
    announcer.textContent = reply ? reply.textContent : '';
  }

  // The old question slides out while the new one slides in, and the panel
  // glides to its new height. Skipped for visitors who ask for less motion.
  function captureStep() {
    const el = stage.querySelector('.planner__step');
    if (calm.matches || !el) return null;
    return { el, top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight, panel: planner.offsetHeight };
  }

  function slide(leaving, back) {
    if (!leaving) return;
    const { el, top, left, width, height, panel } = leaving;
    stage.querySelectorAll('.is-leaving').forEach(old => old.remove());
    planner.classList.add('is-moving');
    planner.classList.toggle('is-back', back);

    // The old question is now only a picture: it can't be used, read out or found
    el.inert = true;
    el.setAttribute('aria-hidden', 'true');
    [el, ...el.querySelectorAll('[id], [data-focus], [data-reply]')].forEach(part => ['id', 'data-focus', 'data-reply'].forEach(name => part.removeAttribute(name)));
    el.classList.add('is-leaving');
    Object.assign(el.style, { top: top + 'px', left: left + 'px', width: width + 'px', height: height + 'px' });
    stage.append(el);
    setTimeout(() => el.remove(), 320);

    const newHeight = planner.offsetHeight;
    if (newHeight !== panel && planner.animate) {
      planner.animate({ height: [panel + 'px', newHeight + 'px'] }, { duration: 560, easing: 'cubic-bezier(0.45, 0, 0.15, 1)' });
    }
  }

  function bringIntoView() {
    const top = planner.getBoundingClientRect().top;
    const header = document.querySelector('.site-header').getBoundingClientRect().bottom;
    if (top < header || top > (window.innerWidth <= 860 ? header + 40 : window.innerHeight * 0.3)) {
      planner.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    }
  }

  // Save one answer, then move to the next step that still needs one
  function answer(step, value) {
    if (step === 'area' && value !== answers.area) { answers.part = ''; answers.typed = false; answers.done.part = false; }
    if (step === 'project' && value.join() !== answers.scopeFor) { answers.scope = ''; answers.done.scope = false; answers.scopeFor = value.join(); }
    answers[step] = value;
    answers.done[step] = true;
    goTo(walking ? STEPS[STEPS.indexOf(step) + 1] : firstOpenStep());
  }

  function goBack() {
    if (answers.step === 'part' && answers.typed) {          // from typing back to the blocks
      answers.typed = false; answers.part = ''; answers.done.part = false;
      return goTo('part', true);
    }
    goTo(STEPS[STEPS.indexOf(answers.step) - 1], true);
  }

  /* --- 3. Drawing each step --------------------------------------------- */
  // Small helper: make('p', { class: 'x' }, 'text', child, …). Text is always
  // added as text, never as HTML, so nothing a visitor types can run.
  function make(tag, attributes = {}, ...children) {
    const el = document.createElement(tag);
    Object.entries(attributes).forEach(([key, value]) => {
      if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else if (value === true) el.setAttribute(key, '');
      else if (value !== false && value != null) el.setAttribute(key, value);
    });
    el.append(...children.filter(child => child != null && child !== false));
    return el;
  }
  const fill = text => text.replace('{area}', answers.area).replace('{part}', answers.part);

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + name);
    svg.append(use);
    return svg;
  }

  function draw() {
    const step = answers.step;
    const drawing = sentTo ? drawSent() : {
      area: () => drawBlocks('area', SETTINGS.areaQuestion, [...SETTINGS.areas.map(a => a.name), SETTINGS.otherArea], { helper: SETTINGS.areaHelper }),
      part: () => mustType() ? drawTyped()
        : drawBlocks('part', fill(SETTINGS.partQuestion), areaInfo().parts, { notListed: true }),
      project: () => drawBlocks('project', SETTINGS.projectQuestion, SETTINGS.projects.map(p => p.name),
        { helper: SETTINGS.projectHelper, several: true, reply: areaReply() }),
      scope: () => drawBlocks('scope', SETTINGS.scopeQuestion,
        answers.project.length > 1 ? SETTINGS.severalScopes : SETTINGS.projects.find(p => p.name === answers.project[0]).scopes),
      home: () => drawBlocks('home', SETTINGS.homeQuestion, SETTINGS.homes.map(h => h.name)),
      timing: () => drawBlocks('timing', SETTINGS.timingQuestion, SETTINGS.timings.map(t => t.name),
        { reply: ['', SETTINGS.homes.find(h => h.name === answers.home).reply] }),
      contact: drawContact,
    }[step]();

    stage.replaceChildren(drawTop(sentTo ? 'sent' : step), drawing);
    const bar = stage.querySelector('.planner__progress span');
    bar.getBoundingClientRect();            // start from the old width, then glide
    bar.style.width = barWidth + '%';
    planner.classList.toggle('is-started', hasStarted() || Boolean(sentTo));
    showPhoto();
    updateFixedButton();
  }

  function areaReply() {
    const key = mustType() ? 'other' : areaInfo().reply;
    return SETTINGS.areaReplies[key].map(fill);
  }

  // Progress bar, Back button and the earlier answers as small tags
  function drawTop(step) {
    const total = STEPS.length - 1;         // questions, not counting the contact details
    const number = step === 'sent' ? total + 2 : STEPS.indexOf(step) + 1;
    const words = SETTINGS.progress;
    const label = (step === 'sent' ? words.sent : step === 'contact' ? words.contact
      : number === total ? words.lastQuestion : words.question).replace('{n}', number).replace('{total}', total);
    const oldWidth = barWidth;
    barWidth = (number / (total + 2)) * 100; // full only once the project is sent
    const tags = [
      ['area', answers.done.part ? '' : answers.area],
      ['part', answers.part],
      ['project', answers.project.join(' + ')],
      ['scope', answers.scope],
      ['home', answers.home],
      ['timing', answers.timing],
    ].filter(([key, text]) => text && answers.done[key] && STEPS.indexOf(key) < number - 1);

    return make('div', { class: 'planner__top' },
      make('div', { class: 'planner__bar' },
        number > 1 && step !== 'sent' && make('button', { class: 'planner__back', type: 'button', onclick: goBack }, 'Back'),
        make('div', { class: 'planner__track' },
          make('p', { class: 'planner__count', 'aria-hidden': 'true' }, label),
          make('div', { class: 'planner__progress', role: 'progressbar', 'aria-label': 'Your progress',
            'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(barWidth), 'aria-valuetext': label },
            make('span', { style: `width:${oldWidth}%` })))),
      step !== 'contact' && step !== 'sent' && tags.length > 0 && make('ul', { class: 'planner__tags', role: 'list', 'aria-label': 'Your answers so far' },
        ...tags.map(([key, text]) => make('li', {},
          make('button', { type: 'button', 'aria-label': `Change: ${text}`, onclick: () => goTo(key) }, text)))));
  }

  const drawReply = reply => reply && make('p', { class: 'planner__reply', 'data-reply': true },
    reply[0] && make('strong', {}, reply[0]), reply[0] && ' ', reply[1]);

  // A question answered with large blocks: real radio buttons, or
  // checkboxes when several can be chosen
  function drawBlocks(step, question, options, { helper, several, reply, notListed } = {}) {
    const chosen = several ? answers.project : [answers[step]];
    const withIcons = step === 'project';
    const next = make('button', { class: 'button button--primary on-light planner__next', type: 'submit', hidden: !several && !answers[step] }, 'Next');
    const error = make('p', { class: 'planner__error', id: 'planner-error', role: 'alert' });
    let arrowKey = false;    // arrow keys only move between blocks; they don't answer

    const blocks = options.map(name => {
      const input = make('input', { type: several ? 'checkbox' : 'radio', name: 'planner-' + step, value: name, checked: chosen.includes(name) });
      if (several) {
        input.addEventListener('change', () => {
          error.textContent = '';
          if (input.checked) lastTicked = name;
          showPhoto(Array.from(input.form.querySelectorAll('input:checked'), el => el.value));
        });
      } else {
        input.addEventListener('keydown', event => { if (event.key.startsWith('Arrow')) arrowKey = true; });
        input.addEventListener('keyup', () => { arrowKey = false; });
        input.addEventListener('click', () => {
          if (arrowKey) { next.hidden = false; return; }
          // Let the block light up before moving on. Another click changes the choice.
          clearTimeout(answering);
          if (calm.matches) return answer(step, name);
          answering = setTimeout(() => answer(step, name), 340);
        });
      }
      return make('label', { class: 'block' + (withIcons ? ' block--icon' : '') }, input,
        make('span', { class: 'block__face' },
          withIcons && icon(SETTINGS.projects.find(p => p.name === name).icon),
          make('span', {}, name)));
    });

    return make('form', { class: 'planner__step', novalidate: true, onsubmit: event => {
      event.preventDefault();
      const picked = Array.from(event.currentTarget.querySelectorAll('input:checked'), input => input.value);
      if (!picked.length) {
        error.textContent = several ? 'Choose at least one to continue.' : 'Choose one to continue.';
        event.currentTarget.querySelector('input').focus();
        return;
      }
      answer(step, several ? picked : picked[0]);
    } },
      drawReply(reply),
      make('fieldset', { 'aria-describedby': helper ? 'planner-helper' : null },
        make('legend', { class: 'planner__question', tabindex: -1, 'data-focus': true }, question),
        helper && make('p', { class: 'planner__helper', id: 'planner-helper' }, helper),
        make('div', { class: 'blocks' }, ...blocks)),
      error,
      make('div', { class: 'planner__actions' }, next,
        notListed && make('button', { class: 'planner__link', type: 'button', onclick: () => {
          answers.typed = true; answers.part = ''; answers.done.part = false;
          goTo('part');
          stage.querySelector('input').focus({ preventScroll: true });
        } }, SETTINGS.notListedLink)));
  }

  // Step 2 when the visitor types their own town or suburb
  function drawTyped() {
    const field = drawField({ name: 'part', label: SETTINGS.typedQuestion, value: answers.part, big: true, autocomplete: 'address-level2' });
    return make('form', { class: 'planner__step', novalidate: true, onsubmit: event => {
      event.preventDefault();
      const value = field.input.value.trim();
      if (!value) return field.fail('Type your town or suburb to continue.');
      answer('part', value);
    } }, field.el, make('div', { class: 'planner__actions' },
      make('button', { class: 'button button--primary on-light', type: 'submit' }, 'Next')));
  }

  // A labelled text field with its own error message
  function drawField({ name, label, value = '', type = 'text', big, optional, lines, ...rest }) {
    const id = 'planner-' + name;
    const input = make(lines ? 'textarea' : 'input', { id, name, type: lines ? null : type, rows: lines, maxlength: lines ? 1000 : 120, 'aria-describedby': id + '-error', 'aria-required': optional ? null : 'true', ...rest });
    input.value = value;
    const error = make('p', { class: 'planner__error', id: id + '-error', role: 'alert' });
    input.addEventListener('input', () => { error.textContent = ''; input.removeAttribute('aria-invalid'); });
    const labelEl = make('label', { for: id, class: big ? 'planner__question' : 'field__label', tabindex: big ? -1 : null, 'data-focus': big },
      label, optional && make('span', {}, ' (optional)'));
    return {
      input,
      el: make('div', { class: 'field' }, labelEl, input, error),
      fail(message) { error.textContent = message; input.setAttribute('aria-invalid', 'true'); input.focus(); },
    };
  }

  // The photo beside the questions changes as soon as a project is ticked. With
  // several ticked it shows the latest one; with none, the starting photo.
  function showPhoto(ticked = answers.done.project || answers.step === 'project' ? answers.project : []) {
    if (!photo) return;
    if (answers.step === 'project' && photo.offsetParent) {     // fetch them early, so the change is instant
      SETTINGS.projects.forEach(p => { new Image().src = SETTINGS.photos[p.photo].src; });
    }
    const name = ticked.includes(lastTicked) ? lastTicked : ticked[ticked.length - 1];
    const project = SETTINGS.projects.find(p => p.name === name);
    const next = SETTINGS.photos[project ? project.photo : 'start'];
    if (photo.getAttribute('src') === next.src) return;
    if (!calm.matches && photo.offsetParent) {      // fade from the old photo to the new one
      const old = photo.cloneNode();
      old.removeAttribute('data-planner-photo');
      old.alt = '';
      photo.closest('figure').insertBefore(old, photoCaption);
      setTimeout(() => {
        const ready = photo.decode ? photo.decode().catch(() => {}) : Promise.resolve();
        ready.then(() => { old.style.opacity = 0; setTimeout(() => old.remove(), 600); });
      });
    }
    photo.src = next.src;
    photo.alt = next.alt;
    photoCaption.textContent = next.caption;
  }

  /* --- 4. Contact details, sending and the reply ------------------------ */
  const lower = text => text.charAt(0).toLowerCase() + text.slice(1);
  const joinList = list => list.length < 2 ? list.join('') : list.slice(0, -1).map((t, i) => i ? lower(t) : t).join(', ') + ' and ' + lower(list[list.length - 1]);

  function drawContact() {
    const name = drawField({ name: 'name', label: 'Name', value: contact.name, autocomplete: 'name' });
    const phone = drawField({ name: 'phone', label: 'WhatsApp or phone number', value: contact.phone, type: 'tel', autocomplete: 'tel' });
    const email = drawField({ name: 'email', label: 'Email', value: contact.email, type: 'email', autocomplete: 'email', optional: true });
    const message = drawField({ name: 'message', label: 'Anything else we should know?', value: contact.message, optional: true, lines: 3 });
    // Spam trap: people never see this field, so only robots fill it in
    const trap = make('input', { name: 'website', type: 'text', tabindex: -1, autocomplete: 'off' });
    const send = make('button', { class: 'button button--primary on-light', type: 'submit' }, 'Send my project');
    const problem = make('div', { class: 'planner__problem', role: 'alert' });

    const form = make('form', { class: 'planner__step', novalidate: true,
      oninput: event => { contact[event.target.name] = event.target.value; },
      onsubmit: async event => {
        event.preventDefault();
        if (sending) return;
        const email_ = contact.email.trim();
        // Check from the bottom up, so the first problem on the page gets the focus
        let ok = true;
        if (email_ && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email_)) { ok = false; email.fail('Check your email address, or leave it blank.'); }
        if (!phoneIsValid(contact.phone)) { ok = false; phone.fail(contact.phone.trim() ? 'Check the number, for example 067 123 4567 or +27 67 123 4567.' : 'Add a number so we can contact you.'); }
        if (!contact.name.trim()) { ok = false; name.fail('Add your name.'); }
        if (!ok) return;

        sending = true;
        send.disabled = true;
        send.textContent = 'Sending...';
        problem.replaceChildren();
        const result = await sendEnquiry();
        sending = false;

        if (result === 'failed') {
          send.disabled = false;
          send.textContent = 'Send my project';
          problem.append(
            make('p', {}, make('strong', {}, "We couldn't confirm that sent."), ' Message us on WhatsApp instead and your answers will be included.'),
            make('div', { class: 'planner__actions' },
              make('a', { class: 'button button--primary on-light', href: whatsappLink(false), target: '_blank', rel: 'noopener' }, 'Message us on WhatsApp'),
              make('button', { class: 'planner__link', type: 'submit' }, 'Try again')));
          return;
        }
        sentTo = { name: contact.name.trim(), link: whatsappLink(true), preview: result === 'preview' };
        answers = blankAnswers();
        contact = blankContact();
        goTo('area');
      } },
      make('p', { class: 'planner__question', tabindex: -1, 'data-focus': true }, 'Your project is ready to send.'),
      make('div', { class: 'summary' },
        make('div', {},
          make('p', { class: 'summary__title' }, `${joinList(answers.project)}, ${lower(answers.scope)}`),
          make('p', {}, `${answers.home}, ${answers.part}`),
          make('p', {}, SETTINGS.timings.find(t => t.name === answers.timing).summary)),
        make('button', { class: 'planner__link', type: 'button', 'aria-label': 'Edit your project', onclick: () => { walking = true; goTo('area'); } }, 'Edit')),
      make('p', { class: 'planner__helper' }, 'Where should we contact you?'),
      make('div', { class: 'fields' }, name.el, phone.el, email.el, message.el),
      make('div', { class: 'planner__trap', 'aria-hidden': 'true' }, make('label', {}, 'Website', trap)),
      problem,
      make('div', { class: 'planner__actions' }, send),
      make('p', { class: 'planner__small' }, "We'll only use your details to respond to your enquiry. ",
        make('button', { class: 'privacy-link', type: 'button', 'data-dialog-open': 'privacy' }, 'Privacy notice')));
    return form;
  }

  // Accepts 067 802 7070, +27 67 802 7070, 0027…, 27… and other countries with a +
  function phoneIsValid(text) {
    const number = text.replace(/[\s().-]/g, '');
    return /^(0[1-9]\d{8}|27\d{9}|(\+|00)[1-9]\d{7,13})$/.test(number);
  }

  // Returns 'sent', 'failed', or 'preview' (this computer only, no address yet)
  async function sendEnquiry() {
    if (!SETTINGS.enquiryUrl) {
      return ['localhost', '127.0.0.1'].includes(location.hostname) ? 'preview' : 'failed';
    }
    // One id per enquiry: "Try again" reuses it, so the Sheet can't get it twice
    if (!answers.id) { answers.id = newId(); remember(); }
    const body = new URLSearchParams({
      id: answers.id,
      name: contact.name.trim(), phone: contact.phone.trim(), email: contact.email.trim(), message: contact.message.trim(),
      area: answers.area, part: answers.part,
      project: answers.project.join(', '), scope: answers.scope, home: answers.home, timing: answers.timing,
      website: contact.website,
    });
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), SETTINGS.timeoutSeconds * 1000);
    try {
      const response = await fetch(SETTINGS.enquiryUrl, { method: 'POST', body, signal: stop.signal });
      const reply = await response.json();
      return reply.ok === true ? 'sent' : 'failed';
    } catch (e) {
      return 'failed';
    } finally {
      clearTimeout(timer);
    }
  }
  const newId = () => crypto.randomUUID ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

  // The WhatsApp message, already filled in. Blank answers are left out.
  function whatsappLink(wasSent) {
    const area = answers.area === SETTINGS.otherArea ? answers.part : `${answers.part}, ${answers.area}`;
    const lines = [
      ['Name', contact.name.trim()],
      ['Area', area],
      ['Project', [answers.project.join(' + '), answers.scope].filter(Boolean).join(', ')],
      ['Home', answers.home],
      ['Start', answers.timing],
      ['Note', wasSent ? '' : contact.message.trim()],   // it never reached us, so include it
    ].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
    const hello = wasSent ? "Hi NS Smart, I've just sent my project through your website." : 'Hi NS Smart,';
    return `https://wa.me/${SETTINGS.whatsappNumber}?text=` + encodeURIComponent(hello + '\n\n' + lines.join('\n'));
  }

  function drawSent() {
    return make('div', { class: 'planner__step planner__sent' },
      sentTo.preview && make('p', { class: 'planner__reply' }, make('strong', {}, 'Preview only.'), ' Nothing was sent: the Google Sheet is not connected yet.'),
      make('p', { class: 'planner__question', tabindex: -1, 'data-focus': true }, `Thanks, ${sentTo.name}. We have your project.`),
      make('p', { class: 'planner__helper' }, 'A director will contact you to talk it through. Want to get started now? Send us a message on WhatsApp.'),
      make('div', { class: 'planner__actions' },
        make('a', { class: 'button button--primary on-light', href: sentTo.link, target: '_blank', rel: 'noopener' }, 'Continue on WhatsApp')));
  }

  /* --- 5. Page buttons and the fixed phone button ------------------------
     data-plan-project="Bathroom"  opens the planner with that project ticked
     data-plan-home="Apartment"    … with that home selected
     data-plan                     … at the visitor's current step */
  document.querySelectorAll('[data-plan], [data-plan-project], [data-plan-home]').forEach(button => {
    button.addEventListener('click', event => {
      event.preventDefault();
      const { planProject, planHome } = button.dataset;
      sentTo = null;             // after sending, these start a new enquiry
      walking = false;
      if (planProject) { answers.project = [planProject]; answers.done.project = false; }
      if (planHome) { answers.home = planHome; answers.done.home = false; }
      const wanted = planProject ? 'project' : planHome ? 'home' : answers.step;
      const open = firstOpenStep();
      goTo(STEPS.indexOf(wanted) < STEPS.indexOf(open) ? wanted : open);
    });
  });

  function updateFixedButton() {
    if (fixedButton) fixedButton.textContent = hasStarted() ? 'Continue my project' : 'Plan my renovation';
  }
  if (fixedButton && 'IntersectionObserver' in window) {
    // Hidden while the planner, the final prompt or the footer is on screen
    const onScreen = new Set();
    const watcher = new IntersectionObserver(entries => {
      entries.forEach(entry => entry.isIntersecting ? onScreen.add(entry.target) : onScreen.delete(entry.target));
      fixedButton.classList.toggle('is-visible', onScreen.size === 0);
    });
    document.querySelectorAll('[data-planner], .cta-band, .site-footer').forEach(el => watcher.observe(el));
  }

  // If the saved answers no longer match SETTINGS (an option was renamed), start fresh
  try { draw(); } catch (e) { answers = blankAnswers(); draw(); }
})();
