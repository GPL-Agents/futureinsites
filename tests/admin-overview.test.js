'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

const overview = require('../api/admin/overview');
const { createSessionToken } = require('../lib/client-auth');
const { verifySessionToken, isAdminRequest } = require('../lib/admin/session');
const { buildJwt } = require('../lib/admin/google');
const { normalizeSites, DEFAULT_SITES } = require('../lib/admin/sites');

const SECRET = crypto.randomBytes(32).toString('base64url');
process.env.CLIENT_SESSION_SECRET = SECRET;

function createResponse() {
  const headers = new Map();
  return {
    statusCode: 200,
    body: '',
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    getHeader(name) { return headers.get(name.toLowerCase()); },
    end(value = '') { this.body = value; },
  };
}

function createRequest({ method = 'GET', cookie = '', url = '/api/admin/overview?days=7' } = {}) {
  return { method, headers: { host: 'www.futureinsites.com', cookie }, url };
}

test('admin session accepts its own workspace and rejects others', () => {
  const adminToken = createSessionToken('admin', { ttl: 600 });
  const clientToken = createSessionToken('trace', { ttl: 600 });

  assert.deepEqual(verifySessionToken(adminToken), { ok: true, workspace: 'admin' });
  assert.equal(verifySessionToken(clientToken).workspace, 'trace');

  const forged = `${adminToken.split('.')[0]}.${Buffer.from('x'.repeat(32)).toString('base64url')}`;
  assert.equal(verifySessionToken(forged).ok, false);
  assert.equal(verifySessionToken('').ok, false);
  assert.equal(verifySessionToken('not-a-token').ok, false);
});

test('admin session rejects an expired token', () => {
  const past = Math.floor(Date.now() / 1000) - 7200;
  const expired = createSessionToken('admin', { ttl: 60, now: past });
  assert.equal(verifySessionToken(expired).ok, false);
});

test('isAdminRequest requires the admin workspace, not just any session', () => {
  const admin = createSessionToken('admin', { ttl: 600 });
  const client = createSessionToken('trace', { ttl: 600 });

  assert.equal(isAdminRequest(createRequest({ cookie: `__Host-fis_client_session=${admin}` })), true);
  assert.equal(isAdminRequest(createRequest({ cookie: `__Host-fis_client_session=${client}` })), false);
  assert.equal(isAdminRequest(createRequest({ cookie: '' })), false);
});

test('overview refuses unauthenticated requests', async () => {
  const response = createResponse();
  await overview(createRequest({ cookie: '' }), response);
  assert.equal(response.statusCode, 401);
  assert.equal(JSON.parse(response.body).error, 'Not signed in.');
});

test('overview returns uptime even when Google is not configured', async () => {
  const saved = {
    key: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
    property: process.env.GA4_PROPERTY_ID,
    site: process.env.GSC_SITE_URL,
  };
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  delete process.env.GA4_PROPERTY_ID;
  delete process.env.GSC_SITE_URL;

  const realFetch = global.fetch;
  global.fetch = async () => new Response('ok', { status: 200 });

  try {
    const token = createSessionToken('admin', { ttl: 600 });
    const response = createResponse();
    await overview(createRequest({ cookie: `__Host-fis_client_session=${token}` }), response);

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.body);
    assert.equal(body.configured.google, false);
    assert.equal(body.ga4, null);
    assert.match(body.ga4Error, /not configured/);
    assert.equal(body.sites.length, DEFAULT_SITES.length);
    assert.ok(body.sites.every((site) => site.ok));
  } finally {
    global.fetch = realFetch;
    if (saved.key) process.env.GOOGLE_SERVICE_ACCOUNT_JSON = saved.key;
    if (saved.property) process.env.GA4_PROPERTY_ID = saved.property;
    if (saved.site) process.env.GSC_SITE_URL = saved.site;
  }
});

test('buildJwt produces a verifiable RS256 assertion', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwt = buildJwt({
    clientEmail: 'svc@example.iam.gserviceaccount.com',
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    now: 1_700_000_000,
  });

  const [header, claims, signature] = jwt.split('.');
  assert.equal(jwt.split('.').length, 3);

  const decodedHeader = JSON.parse(Buffer.from(header, 'base64url'));
  assert.deepEqual(decodedHeader, { alg: 'RS256', typ: 'JWT' });

  const decodedClaims = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(decodedClaims.iss, 'svc@example.iam.gserviceaccount.com');
  assert.equal(decodedClaims.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(decodedClaims.exp - decodedClaims.iat, 3600);

  const verified = crypto.createVerify('RSA-SHA256')
    .update(`${header}.${claims}`)
    .verify(publicKey, Buffer.from(signature, 'base64url'));
  assert.equal(verified, true);
});

test('site configuration falls back to defaults and ignores junk', () => {
  assert.deepEqual(normalizeSites(''), DEFAULT_SITES);

  const parsed = normalizeSites(JSON.stringify([
    { name: 'One', url: 'https://one.example/' },
    { name: 'Bad', url: 'not a url' },
    { url: 'ftp://nope.example/' },
    { name: 'Two', url: 'https://two.example/path' },
  ]));
  assert.deepEqual(parsed.map((site) => site.url), ['https://one.example/', 'https://two.example/path']);

  assert.throws(() => normalizeSites('{not json'), /ADMIN_SITES_JSON/);
});
