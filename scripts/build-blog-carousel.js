#!/usr/bin/env node
// Regenerates the homepage blog carousel from blog/manifest.json.
// Runs at deploy time (vercel.json buildCommand) and can be run manually:
//   node scripts/build-blog-carousel.js
//   node scripts/build-blog-carousel.js --check   (exit 1 if out of date)
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const INDEX = path.join(ROOT, 'index.html');
const MANIFEST = path.join(ROOT, 'blog', 'manifest.json');
const LIMIT = 9;

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function humanDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return MONTHS[m - 1] + ' ' + d + ', ' + y;
}

function slide(post) {
  const href = 'blog/' + post.slug + '.html';
  const img = post.image ? 'blog/' + post.image : 'images/fis.blog.hero.final.png';
  const alt = esc(post.title);
  return '<a class="blog-slide" href="' + esc(href) + '">'
    + '<div class="blog-slide-art"><img src="' + esc(img) + '" alt="' + alt + '" loading="lazy" width="480" height="320"></div>'
    + '<div class="blog-slide-copy">'
    + '<time class="blog-date" datetime="' + esc(post.date) + '">' + esc(humanDate(post.date)) + '</time>'
    + '<h3>' + esc(post.title) + '</h3>'
    + '<p>' + esc(post.excerpt) + '</p>'
    + '<span class="blog-read">Read the article <span aria-hidden="true">\u2192</span></span>'
    + '</div></a>';
}

function render(posts) {
  return posts
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, LIMIT)
    .map(slide)
    .join('');
}

const html = fs.readFileSync(INDEX, 'utf8');
const start = html.indexOf('<div id="blog-track"');
if (start < 0) { console.error('blog-track not found in index.html'); process.exit(2); }
const openEnd = html.indexOf('>', start) + 1;
const firstSlide = html.indexOf('<a class="blog-slide"', openEnd);
const afterSlides = html.indexOf('</div>', html.lastIndexOf('</a>', html.indexOf('</section>', openEnd)));
if (firstSlide < 0 || afterSlides < 0) { console.error('could not locate slide block'); process.exit(2); }

const posts = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const next = html.slice(0, firstSlide) + render(posts) + html.slice(afterSlides);

if (process.argv.includes('--check')) {
  if (next !== html) { console.error('Homepage carousel out of date (run node scripts/build-blog-carousel.js)'); process.exit(1); }
  console.log('Homepage carousel in sync with blog/manifest.json');
  process.exit(0);
}

if (next === html) { console.log('Homepage carousel already in sync'); process.exit(0); }
fs.writeFileSync(INDEX, next, 'utf8');
console.log('Homepage carousel rebuilt from blog/manifest.json');
