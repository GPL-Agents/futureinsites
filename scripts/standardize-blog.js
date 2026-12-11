#!/usr/bin/env node
// Standardize every blog post on one article layout: the same dark header,
// the same 960px content column, and one icon based share row aligned with the
// text. Idempotent: rerun it after publishing a post.
// Usage: node scripts/standardize-blog.js [--dry] [--only slug]
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BLOG = path.join(ROOT, 'blog');
const SITE = 'https://www.futureinsites.com';
const DRY = process.argv.includes('--dry');
const ONLY = process.argv.slice(2).find((arg) => !arg.startsWith('--'));

const manifest = JSON.parse(fs.readFileSync(path.join(BLOG, 'manifest.json'), 'utf8'));
const posts = new Map(manifest.map((post) => [post.slug, post]));

const LI_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z"/></svg>';
const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.451-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117l11.966 15.644Z"/></svg>';
const MAIL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
const LINK_ICON = '<svg class="fis-icon-link" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
const CHECK_ICON = '<svg class="fis-icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';

const escape = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const decode = (value) => String(value ?? '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/\s+/g, ' ')
  .trim();

function fullDate(iso) {
  const date = new Date(iso + 'T12:00:00Z');
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function monthOnly(iso) {
  const date = new Date(iso + 'T12:00:00Z');
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function readingMinutes(content) {
  const text = decode(content.replace(/<[^>]+>/g, ' '));
  const words = text ? text.split(/\s+/).length : 0;
  return Math.max(1, Math.ceil(words / 220));
}

function shareBlock({ title, url }) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  return `    <div class="fis-share" data-share-row role="group" aria-label="Share this article">
      <span class="fis-share-label">Share</span>
      <a class="fis-share-btn" data-share="linkedin" href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener" aria-label="Share on LinkedIn" title="Share on LinkedIn">${LI_ICON}</a>
      <a class="fis-share-btn" data-share="x" href="https://x.com/intent/tweet?url=${u}&amp;text=${t}" target="_blank" rel="noopener" aria-label="Share on X" title="Share on X">${X_ICON}</a>
      <a class="fis-share-btn" data-share="email" href="mailto:?subject=${t}&amp;body=${u}" aria-label="Share by email" title="Share by email">${MAIL_ICON}</a>
      <button class="fis-share-btn" type="button" data-share="copy" aria-label="Copy link" title="Copy link">${LINK_ICON}${CHECK_ICON}</button>
      <span class="fis-sr" data-share-status aria-live="polite"></span>
    </div>`;
}

function normalizeContent(content) {
  return content
    .replace(/<div class="fis-share"[\s\S]*?<\/div>\s*/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extract(html) {
  const oldContent = html.match(/<div class="post-content">([\s\S]*)<\/div>\s*<\/article>/i);
  if (oldContent) {
    const dateText = decode((html.match(/<div class="post-date">([\s\S]*?)<\/div>/i) || [])[1] || '');
    const start = html.indexOf('<article>');
    const end = html.indexOf('</article>', start) + '</article>'.length;
    return {
      template: 'old',
      content: normalizeContent(oldContent[1]),
      dateText,
      monthOnly: Boolean(dateText && !dateText.includes(',')),
      start,
      end
    };
  }

  const articleContent = html.match(/<article class="article-body">([\s\S]*?)<\/article>\s*(<\/main>)?/i);
  if (articleContent) {
    const dateText = decode((html.match(/<time[^>]*>([\s\S]*?)<\/time>/i) || [])[1] || '');
    const mainStart = html.indexOf('<main');
    const start = mainStart >= 0 ? mainStart : html.indexOf('<div class="article-header">');
    const end = html.indexOf(articleContent[0], start) + articleContent[0].length;
    return {
      template: 'new',
      content: normalizeContent(articleContent[1]),
      dateText,
      monthOnly: false,
      start,
      end
    };
  }

  const divBody = html.match(/<div class="article-body">([\s\S]*?)<\/div>\s*(?=<!-- CTA|<!-- FOOTER|<footer)/i);
  if (divBody) {
    const start = html.indexOf('<div class="article-header">');
    const end = html.indexOf(divBody[0], start) + divBody[0].length;
    return {
      template: 'div',
      content: normalizeContent(divBody[1]),
      dateText: '',
      monthOnly: false,
      start,
      end
    };
  }

  return null;
}

let changed = 0;
let skipped = 0;

for (const file of fs.readdirSync(BLOG).filter((name) => name.endsWith('.html') && !['index.html', 'template.html'].includes(name))) {
  const slug = file.replace(/\.html$/, '');
  if (ONLY && ONLY !== slug) continue;
  const post = posts.get(slug);
  if (!post) {
    console.log(`skip ${file}: not in manifest.json`);
    skipped += 1;
    continue;
  }

  let html = fs.readFileSync(path.join(BLOG, file), 'utf8');
  const found = extract(html);
  if (!found) {
    console.log(`skip ${file}: no article content found`);
    skipped += 1;
    continue;
  }

  const dateLabel = found.monthOnly ? monthOnly(post.date) : fullDate(post.date);
  const eyebrow = (post.tags && post.tags[0]) || 'Research';
  const url = `${SITE}/blog/${slug}`;
  const minutes = readingMinutes(found.content);

  const replacement = `<main data-blog-standard="2">
  <div class="article-header">
    <div class="article-header-inner">
      <a href="/blog" class="back-link">&larr; Back to Blog</a>
      <span class="article-eyebrow">${escape(eyebrow)}</span>
      <h1>${escape(post.title)}</h1>
      <p class="article-deck">${escape(post.excerpt)}</p>
      <div class="article-meta"><span>${escape(post.author || 'Greg Loeffelholz')}</span><span class="dot"></span><time datetime="${escape(post.date)}">${escape(dateLabel)}</time><span class="dot"></span><span>${minutes} min read</span></div>
    </div>
  </div>
  <article class="article-body">
${shareBlock({ title: post.title, url })}
${found.content}
  </article>
</main>`;

  if (found.start < 0 || found.end <= found.start) {
    console.log(`skip ${file}: could not locate article region`);
    skipped += 1;
    continue;
  }
  let out = (html.slice(0, found.start) + replacement + html.slice(found.end))
    .replace(/\s*<style>\s*\.fis-share[\s\S]*?<\/style>/i, '')
    .replace(/\n{3,}/g, '\n\n');

  if (!out.includes('css/blog-article.css')) {
    out = out.replace(/<\/head>/i, '  <link rel="stylesheet" href="../css/blog-article.css">\n</head>');
  }
  if (!out.includes('js/share.js')) {
    out = out.replace(/<\/body>/i, '  <script src="../js/share.js" defer></script>\n</body>');
  }

  if (DRY) {
    console.log(`would update ${file} (${found.template}, ${minutes} min, ${eyebrow})`);
  } else {
    fs.writeFileSync(path.join(BLOG, file), out, 'utf8');
    console.log(`updated ${file} (${found.template}, ${minutes} min, ${eyebrow})`);
  }
  changed += 1;
}

console.log(`\n${DRY ? 'dry run ' : ''}changed=${changed} skipped=${skipped}`);
