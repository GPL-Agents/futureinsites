#!/usr/bin/env node
// One-off: add per-post social meta, a share row, and the share script to blog posts.
// Usage: node scripts/build-social.js [--dry] [slug]
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const BLOG = path.join(ROOT, 'blog');
const OG_DIR = path.join(BLOG, 'og');
const SITE = 'https://www.futureinsites.com';
const DRY = process.argv.includes('--dry');
const ONLY = process.argv.slice(2).find(a => !a.startsWith('--'));

const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const CSS = `
  .fis-share { display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; margin:1.25rem 0 2rem; }
  .fis-share .fis-share-label { font-size:.8rem; letter-spacing:.08em; text-transform:uppercase; color:var(--muted,#64748B); margin-right:.25rem; }
  .fis-share a.fis-share-btn, .fis-share button.fis-share-btn {
    display:inline-flex; align-items:center; gap:.4rem; padding:.45rem .8rem; font-size:.85rem; font-weight:600;
    border:1px solid var(--border,#E4E7EE); border-radius:999px; background:#fff; color:var(--dark,#0B0C10);
    text-decoration:none; cursor:pointer; line-height:1.1; transition:border-color .15s, color .15s, background .15s;
  }
  .fis-share a.fis-share-btn:hover, .fis-share button.fis-share-btn:hover { border-color:var(--accent,#2563EB); color:var(--accent,#2563EB); text-decoration:none; }
  .fis-share button.is-copied { border-color:#16A34A; color:#16A34A; }
`;

function pickImage(html, slug) {
  const article = (html.match(/<article[\s\S]*?<\/article>/i) || [html])[0];
  const imgs = [...article.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map(m => m[1])
    .filter(src => !/^(https?:|data:)/i.test(src));
  if (!imgs.length) return null;
  const toks = slug.split('-').filter(t => t.length > 3);
  const scored = imgs.map(src => {
    const base = path.basename(src).toLowerCase();
    let score = 0;
    toks.forEach(t => { if (base.includes(t)) score += 1; });
    if (/hero|social|card/.test(base)) score += 1;
    return { src, score };
  }).sort((a,b) => b.score - a.score);
  return scored[0].src;
}

async function makeDefault() {
  const out = path.join(ROOT, 'images', 'og-default.jpg');
  if (fs.existsSync(out)) return out;
  const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B0C10"/><stop offset="1" stop-color="#12141A"/></linearGradient></defs>
    <rect width="1200" height="630" fill="url(#g)"/>
    <circle cx="1050" cy="90" r="180" fill="#2563EB" opacity="0.18"/>
    <text x="80" y="300" font-family="Manrope,Inter,Arial,sans-serif" font-size="64" font-weight="800" fill="#FFFFFF">FutureInSites</text>
    <text x="80" y="360" font-family="Inter,Arial,sans-serif" font-size="30" fill="#94A3B8">AI Strategy & Engineering</text>
    <rect x="80" y="420" width="120" height="6" fill="#2DD4FF"/>
  </svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(out);
  return out;
}

async function ogImageFor(slug, srcRel, defaultImg) {
  const dir = path.dirname(path.join(BLOG, 'index.html'));
  const srcAbs = srcRel ? path.resolve(BLOG, srcRel) : null;
  if (!srcAbs || !fs.existsSync(srcAbs)) return { file: defaultImg, abs: path.relative(ROOT, defaultImg) };
  const out = path.join(OG_DIR, slug + '.jpg');
  if (!fs.existsSync(out)) {
    await sharp(srcAbs).resize(1200, 630, { fit: 'cover', position: 'attention' })
      .composite([{ input: Buffer.from('<svg width="1200" height="630"><rect width="1200" height="630" fill="#000" opacity="0.06"/></svg>') }])
      .jpeg({ quality: 82 }).toFile(out);
  }
  return { file: out, abs: 'blog/og/' + slug + '.jpg' };
}

function metaBlock(o) {
  return `  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="FutureInSites" />
  <meta property="og:title" content="${esc(o.title)}" />
  <meta property="og:description" content="${esc(o.desc)}" />
  <meta property="og:url" content="${esc(o.url)}" />
  <meta property="og:image" content="${esc(o.image)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(o.title)}" />
  <meta name="twitter:description" content="${esc(o.desc)}" />
  <meta name="twitter:image" content="${esc(o.image)}" />
`;
}

function shareBlock(o) {
  const u = encodeURIComponent(o.url);
  const t = encodeURIComponent(o.title);
  return `    <div class="fis-share" data-share-row aria-label="Share this article">
      <span class="fis-share-label">Share</span>
      <a class="fis-share-btn" data-share="linkedin" href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener">LinkedIn</a>
      <a class="fis-share-btn" data-share="x" href="https://x.com/intent/tweet?url=${u}&amp;text=${t}" target="_blank" rel="noopener">X</a>
      <a class="fis-share-btn" data-share="email" href="mailto:?subject=${t}&amp;body=${u}">Email</a>
      <button class="fis-share-btn" type="button" data-share="copy">Copy link</button>
    </div>
`;
}

(async () => {
  if (!fs.existsSync(OG_DIR)) fs.mkdirSync(OG_DIR, { recursive: true });
  const defaultImg = await makeDefault();
  const files = fs.readdirSync(BLOG).filter(f => f.endsWith('.html') && !['index.html','template.html'].includes(f));
  let changed = 0, skipped = 0;
  for (const f of files) {
    const slug = f.replace(/\.html$/, '');
    if (ONLY && ONLY !== slug) continue;
    let html = fs.readFileSync(path.join(BLOG, f), 'utf8');
    if (html.includes('data-share-row')) { skipped++; continue; }

    const h1 = (html.match(/<header class="post-header">[\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]
      || (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || slug;
    const title = h1.replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&rsquo;/gi, "'")
      .replace(/&quot;|&ldquo;|&rdquo;/gi, '"').replace(/&mdash;/gi, ' - ')
      .replace(/\s+/g, ' ').trim();
    const desc = ((html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || title).trim();
    const canon = (html.match(/<link rel="canonical" href="([^"]+)"/i) || [])[1] || (SITE + '/blog/' + slug);
    const src = pickImage(html, slug);
    const og = await ogImageFor(slug, src, defaultImg);
    const image = SITE + '/' + og.abs.replace(/\\/g, '/');

    let out = html;
    if (!/<meta property="og:image"/i.test(out)) {
      out = out.replace(/<\/head>/i, metaBlock({ title, desc, url: canon, image }) + '</head>');
    }
    if (!/\.fis-share\s*\{/.test(out)) {
      out = out.replace(/<\/head>/i, '  <style>' + CSS + '</style>\n</head>');
    }
    if (/<header class="post-header">[\s\S]*?<\/header>/i.test(out)) {
      out = out.replace(/(<header class="post-header">[\s\S]*?<\/header>)/i, '$1\n' + shareBlock({ title, url: canon }));
    } else {
      out = out.replace(/(<article[^>]*>)/i, '$1\n' + shareBlock({ title, url: canon }));
    }
    if (!/js\/share\.js/.test(out)) {
      out = out.replace(/<\/body>/i, '  <script src="../js/share.js" defer></script>\n</body>');
    }
    if (DRY) {
      console.log('--- ' + f + ' | img=' + og.abs + ' | title=' + title.slice(0, 60));
    } else {
      fs.writeFileSync(path.join(BLOG, f), out, 'utf8');
    }
    changed++;
  }
  console.log(`\n${DRY ? 'dry-run ' : ''}changed=${changed} skipped=${skipped}`);
})();
