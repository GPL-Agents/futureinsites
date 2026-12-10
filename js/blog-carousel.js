// Keeps the homepage "From the blog" carousel in sync with blog/manifest.json.
// The static markup in index.html is the no-JS fallback; this only replaces it
// when the newest post differs, so a new article appears without a manual edit.
(function () {
  var track = document.getElementById('blog-track');
  if (!track) return;
  var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var LIMIT = 9;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function human(iso) {
    var p = String(iso).split('-');
    return MONTHS[(+p[1]) - 1] + ' ' + (+p[2]) + ', ' + p[0];
  }
  function slide(p) {
    return '<a class="blog-slide" href="blog/' + esc(p.slug) + '.html">'
      + '<div class="blog-slide-art"><img src="blog/' + esc(p.image) + '" alt="' + esc(p.title) + '" loading="lazy" width="480" height="320"></div>'
      + '<div class="blog-slide-copy">'
      + '<time class="blog-date" datetime="' + esc(p.date) + '">' + esc(human(p.date)) + '</time>'
      + '<h3>' + esc(p.title) + '</h3><p>' + esc(p.excerpt) + '</p>'
      + '<span class="blog-read">Read the article <span aria-hidden="true">\u2192</span></span>'
      + '</div></a>';
  }

  fetch('/blog/manifest.json', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (posts) {
      if (!Array.isArray(posts) || !posts.length) return;
      var top = posts.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, LIMIT);
      var first = track.querySelector('.blog-slide');
      if (first && first.getAttribute('href') === 'blog/' + top[0].slug + '.html') return;
      track.innerHTML = top.map(slide).join('');
    })
    .catch(function () { /* keep static fallback */ });
})();
