const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('homepage blog carousel matches blog/manifest.json', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'build-blog-carousel.js'), '--check'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
});
