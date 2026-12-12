/* Case study search: searches every page of this case study from the nav. */
(function () {
  var BASE = '/case-studies/benchmark-senior-living';
  var input = document.getElementById('search-input');
  var panel = document.getElementById('search-results');
  var wrap = document.getElementById('nav-search');
  if (!input || !panel || !wrap) return;
  var INDEX = null, loading = null;

  function load() {
    if (INDEX) return Promise.resolve(INDEX);
    if (!loading) loading = fetch(BASE + '/search-index.json').then(function (r) { return r.json(); }).then(function (d) { INDEX = d; return d; }).catch(function () { INDEX = []; return INDEX; });
    return loading;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function mark(str, q) {
    var i = str.toLowerCase().indexOf(q.toLowerCase());
    if (i === -1) return esc(str);
    return esc(str.slice(0, i)) + '<strong>' + esc(str.slice(i, i + q.length)) + '</strong>' + esc(str.slice(i + q.length));
  }
  function here() { return location.pathname.replace(/\.html$/, '').replace(/\/$/, ''); }

  function search(q) {
    var lq = q.toLowerCase(), out = [], seen = {};
    INDEX.forEach(function (it) {
      var i = it.t.toLowerCase().indexOf(lq);
      if (i === -1) return;
      var key = it.u + '|' + it.t.slice(0, 60);
      if (seen[key]) return; seen[key] = 1;
      var start = Math.max(0, i - 35);
      var ex = (start > 0 ? '…' : '') + it.t.slice(start, start + 95) + (it.t.length > start + 95 ? '…' : '');
      out.push({ u: it.u, p: it.p, s: it.s, ex: ex });
    });
    var cur = here();
    out.sort(function (a, b) { return (b.u === cur) - (a.u === cur); });
    return out.slice(0, 12);
  }

  function render(q) {
    var res = search(q);
    if (!res.length) {
      panel.innerHTML = '<div class="srp-empty">No results for "' + esc(q) + '"</div>';
    } else {
      panel.innerHTML = '<div class="srp-header">' + res.length + (res.length === 12 ? '+' : '') + ' result' + (res.length > 1 ? 's' : '') + ' in this case study</div>' +
        res.map(function (r) {
          return '<a class="srp-item" href="' + esc(r.u) + '?find=' + encodeURIComponent(q) + '">' +
            '<span class="srp-item-label">' + esc(r.p) + (r.s ? ' &middot; ' + esc(r.s) : '') + '</span>' +
            '<span class="srp-item-excerpt">' + mark(r.ex, q) + '</span></a>';
        }).join('');
      panel.querySelectorAll('.srp-item').forEach(function (a) {
        a.addEventListener('click', function (e) {
          var url = new URL(a.href);
          if (url.pathname.replace(/\.html$/, '') === here()) { e.preventDefault(); panel.style.display = 'none'; find(url.searchParams.get('find'), a.querySelector('.srp-item-excerpt').textContent); }
        });
      });
    }
    panel.style.display = 'block';
  }

  function find(q, excerpt) {
    if (!q) return;
    var lq = q.toLowerCase();
    var probe = excerpt ? excerpt.replace(/…/g, '').trim().slice(0, 40).toLowerCase() : '';
    var els = document.querySelectorAll('main h1, main h2, main h3, main p, main li, main td, section h2, section h3, section p, section li, section td, section .section-label, blockquote');
    var hit = null, fallback = null;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest('nav') || el.closest('footer') || el.closest('.search-results-panel')) continue;
      var t = el.textContent.replace(/\s+/g, ' ').toLowerCase();
      if (t.indexOf(lq) === -1) continue;
      if (!fallback) fallback = el;
      if (!probe || t.indexOf(probe) !== -1) { hit = el; break; }
    }
    hit = hit || fallback;
    if (!hit) return;
    hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
    hit.classList.add('search-highlight');
    setTimeout(function () { hit.classList.remove('search-highlight'); }, 2800);
  }

  input.addEventListener('focus', load);
  input.addEventListener('input', function () {
    var q = this.value.trim();
    if (q.length < 2) { panel.style.display = 'none'; return; }
    load().then(function () { if (input.value.trim() === q) render(q); });
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { panel.style.display = 'none'; input.blur(); }
    if (e.key === 'Enter') { var first = panel.querySelector('.srp-item'); if (first) first.click(); }
  });
  document.getElementById('search-btn').addEventListener('click', function () { input.focus(); });
  document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) panel.style.display = 'none'; });

  var q = new URLSearchParams(location.search).get('find');
  if (q) {
    var go = function () { setTimeout(function () { find(q); }, 350); };
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
  }
})();
