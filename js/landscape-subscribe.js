// /landscape subscription capture: inline form + exit-intent modal.
// A monthly email about new AI tools, technology, and market changes.
(function () {
  var STORAGE_KEY = 'fis-landscape-exit-v1';
  var SEEN_KEY = 'fis-landscape-subscribed-v1';

  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
      else if (window.dataLayer) window.dataLayer.push(Object.assign({ event: name }, params || {}));
    } catch (e) {}
  }

  function catValues(form) {
    return Array.prototype.slice.call(form.querySelectorAll('input[name="category"]:checked')).map(function (i) { return i.value; });
  }

  function wire(form, source) {
    if (!form) return;
    var status = form.querySelector('.fis-sub-status');
    var button = form.querySelector('button[type="submit"]');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var email = (form.querySelector('input[name="email"]') || {}).value || '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        if (status) { status.textContent = 'Enter a valid email address.'; status.className = 'fis-sub-status is-error'; }
        return;
      }
      if (button) { button.disabled = true; button.textContent = 'Sending...'; }
      if (status) { status.textContent = ''; status.className = 'fis-sub-status'; }
      fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          categories: catValues(form),
          source: source,
          page: location.pathname,
          website: (form.querySelector('input[name="website"]') || {}).value || ''
        })
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j.ok, error: j.error }; }); })
        .then(function (res) {
          if (res.ok) {
            if (status) { status.textContent = 'You are on the list. You will get the next landscape as soon as it is posted.'; status.className = 'fis-sub-status is-ok'; }
            try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) {}
            track('sign_up', { method: 'landscape_monthly', form_source: source });
            form.reset();
            if (button) { button.textContent = 'Subscribed'; setTimeout(function () { button.disabled = false; button.textContent = 'Get the monthly update'; }, 4000); }
          } else {
            if (status) { status.textContent = res.error || 'Could not save that. Try again, or email strategy@futureinsites.com.'; status.className = 'fis-sub-status is-error'; }
            if (button) { button.disabled = false; button.textContent = 'Get the monthly update'; }
          }
        }).catch(function () {
          if (status) { status.textContent = 'Network error. Try again in a moment.'; status.className = 'fis-sub-status is-error'; }
          if (button) { button.disabled = false; button.textContent = 'Get the monthly update'; }
        });
    });
  }

  wire(document.getElementById('fis-sub-form'), 'inline');
  wire(document.getElementById('fis-exit-form'), 'exit_intent');

  // Exit-intent modal: pointer leaves through the top of the viewport, or a
  // tab switch after real reading time. Once per visitor, never on load.
  var modal = document.getElementById('fis-exit');
  if (!modal) return;
  var shown = false;
  function already() {
    try { return localStorage.getItem(STORAGE_KEY) === '1' || localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; }
  }
  function open() {
    if (shown || already()) return;
    shown = true;
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch (e) {}
    modal.hidden = false;
    document.body.classList.add('fis-modal-open');
    var focusEl = modal.querySelector('input[name="email"]');
    if (focusEl) setTimeout(function () { focusEl.focus(); }, 60);
    track('exit_intent_shown', { page: location.pathname });
  }
  function close() {
    modal.hidden = true;
    document.body.classList.remove('fis-modal-open');
  }
  modal.addEventListener('click', function (ev) {
    if (ev.target === modal || ev.target.closest('[data-close-exit]')) close();
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !modal.hidden) close(); });

  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (!coarse) {
    document.addEventListener('mouseout', function (ev) {
      if (!ev.relatedTarget && ev.clientY <= 0) open();
    });
  }
  var start = Date.now();
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && Date.now() - start > 45000) open();
  });
})();
