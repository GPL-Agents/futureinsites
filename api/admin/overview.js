'use strict';

// GET /api/admin/overview?days=7
//
// Traffic for the site, counted by Vercel when the page was served -- no
// cookies, no consent gate, no third-party dashboard.

const { fetchAnalytics, readConfig } = require('../../lib/admin/analytics');
const { checkSite } = require('../../lib/admin/sites');
const { isAdminRequest } = require('../../lib/admin/session');

const CACHE_TTL_MS = 60 * 1000;
const cache = new Map(); // days -> { at, payload }

function sendJson(response, status, body) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'private, no-store');
  response.end(JSON.stringify(body));
}

function parseDays(raw) {
  const days = Number.parseInt(raw, 10);
  return [1, 7, 28, 90].includes(days) ? days : 7;
}

module.exports = async function overview(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return sendJson(response, 405, { error: 'Method not allowed.' });
  }
  if (!isAdminRequest(request)) return sendJson(response, 401, { error: 'Not signed in.' });

  const url = new URL(request.url, 'https://www.futureinsites.com');
  const days = parseDays(url.searchParams.get('days'));
  const refresh = url.searchParams.get('refresh') === '1';

  const cached = cache.get(days);
  if (!refresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return sendJson(response, 200, { ...cached.payload, cached: true });
  }

  const config = readConfig();
  let analytics = null;
  let analyticsError = null;
  try {
    analytics = await fetchAnalytics({ days, config });
  } catch (error) {
    console.error('[admin/overview] analytics failed:', error?.message);
    analyticsError = (error?.message || 'analytics failed').slice(0, 300);
  }

  const site = await checkSite({ name: 'FutureInSites', url: 'https://www.futureinsites.com/' });

  const payload = {
    generatedAt: new Date().toISOString(),
    configured: { vercel: Boolean(config.token) },
    analyticsError,
    analytics,
    site,
  };

  cache.set(days, { at: Date.now(), payload });
  return sendJson(response, 200, { ...payload, cached: false });
};
