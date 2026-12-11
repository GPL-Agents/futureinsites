// Article share row: LinkedIn, X, email, copy link. Fires a GA4 "share" event
// with method + page path. Loaded with defer from every blog post.
(function () {
  function track(method) {
    var path = location.pathname.replace(/\.html$/, '');
    var payload = { method: method, page_path: path, content_type: 'article' };
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'share', payload);
      } else if (window.dataLayer) {
        window.dataLayer.push(Object.assign({ event: 'share' }, payload));
      }
    } catch (e) { /* measurement must never break sharing */ }
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); resolve(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-share]');
    if (!el) return;
    var method = el.getAttribute('data-share');
    if (method === 'copy') {
      ev.preventDefault();
      if (el.classList.contains('is-copied')) return;
      copy(location.href.split('#')[0]).then(function () {
        var status = document.querySelector('[data-share-status]');
        el.classList.add('is-copied');
        el.setAttribute('aria-label', 'Link copied');
        el.setAttribute('title', 'Link copied');
        if (status) status.textContent = 'Link copied';
        setTimeout(function () {
          el.classList.remove('is-copied');
          el.setAttribute('aria-label', 'Copy link');
          el.setAttribute('title', 'Copy link');
          if (status) status.textContent = '';
        }, 2000);
        track('copy_link');
      }).catch(function () { track('copy_failed'); });
      return;
    }
    track(method);
  });
})();
