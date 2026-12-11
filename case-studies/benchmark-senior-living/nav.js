/* Case study nav: mobile menu and More dropdown. */
(function () {
  var btn = document.getElementById('nav-hamburger');
  var menu = document.getElementById('nav-links-menu');
  if (btn && menu) {
    btn.addEventListener('click', function () { menu.classList.toggle('open'); });
    document.addEventListener('click', function (e) {
      if (!btn.contains(e.target) && !menu.contains(e.target)) menu.classList.remove('open');
    });
  }
  var more = document.querySelector('.nav-more');
  var mbtn = more && more.querySelector('.nav-more-btn');
  if (more && mbtn) {
    mbtn.addEventListener('click', function (e) { e.preventDefault(); more.classList.toggle('open'); });
    document.addEventListener('click', function (e) { if (!more.contains(e.target)) more.classList.remove('open'); });
    more.querySelectorAll('.nav-more-dropdown a').forEach(function (a) {
      a.addEventListener('click', function () { more.classList.remove('open'); });
    });
  }
})();
