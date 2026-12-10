'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

const overview = require('../api/admin/overview');
const { createSessionToken } = require('../lib/client-auth');
const { isAdminRequest, verifySessionToken } = require('../lib/admin/session');
const { range, readConfig } = require('../lib/admin/analytics');

process.env.CLIENT_SESSION_SECRET = crypto.randomBytes(32).toString('base64url');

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

test('only the admin workspace passes the gate', () => {
  const admin = createSessionToken('admin', { ttl: 600 });
  const client = createSessionToken('trace', { ttl: 600 });

  assert.equal(verifySessionToken(admin).workspace, 'admin');
  assert.equal(isAdminRequest(createRequest({ cookie: `__Host-fis_client_session=${admin}` })), true);
  assert.equal(isAdminRequest(createRequest({ cookie: `__Host-fis_client_session=${client}` })), false);
  assert.equal(isAdminRequest(createRequest({ cookie: '' })), false);
});

test('a tampered token is rejected', () => {
  const token = createSessionToken('admin', { ttl: 600 });
  const forged = `${token.split('.')[0]}.${Buffer.from('x'.repeat(32)).toString('base64url')}`;
  assert.equal(verifySessionToken(forged).ok, false);
});

test('an expired token is rejected', () => {
  const past = Math.floor(Date.now() / 1000) - 7200;
  assert.equal(verifySessionToken(createSessionToken('admin', { ttl: 60, now: past })).ok, false);
});

test('overview refuses unauthenticated requests', async () => {
  const response = createResponse();
  await overview(createRequest({ cookie: '' }), response);
  assert.equal(response.statusCode, 401);
});

test('overview works without a token and reports the error instead of crashing', async () => {
  const saved = process.env.VERCEL_TOKEN;
  delete process.env.VERCEL_TOKEN;

  const realFetch = global.fetch;
  global.fetch = async () => new Response('ok', { status: 200 });

  try {
    const token = createSessionToken('admin', { ttl: 600 });
    const response = createResponse();
    await overview(createRequest({ cookie: `__Host-fis_client_session=${token}`, url: '/api/admin/overview?days=1&refresh=1' }), response);

    assert.equal(response.statusCode, 200);
    const body = JSON.parse(response.body);
    assert.equal(body.analytics, null);
    assert.match(body.analyticsError, /VERCEL_TOKEN/);
    assert.equal(body.site.ok, true);
  } finally {
    global.fetch = realFetch;
    if (saved) process.env.VERCEL_TOKEN = saved;
  }
});

test('range covers whole days and the requested span', () => {
  const now = new Date('2026-12-10T15:00:00Z');
  const r = range(7, now);
  assert.equal(r.until, '2026-12-11T00:00:00.000Z');
  assert.equal(r.since, '2026-12-04T00:00:00.000Z');
});

test('config reads project and team from env', () => {
  const config = readConfig({ VERCEL_TOKEN: 'x', VERCEL_TEAM_ID: 'team_1', VERCEL_PROJECT_ID: 'prj_1' });
  assert.deepEqual(config, { token: 'x', teamId: 'team_1', projectId: 'prj_1' });

  const defaults = readConfig({});
  assert.equal(defaults.teamId.startsWith('team_'), true);
  assert.equal(defaults.projectId.startsWith('prj_'), true);
});
