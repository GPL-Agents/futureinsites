'use strict';

// GET /api/admin/overview?days=7
//
// One payload for the admin dashboard: analytics totals, search performance,
// and uptime. Each source fails independently -- a 403 from Google must not
// blank the uptime panel.

const { fetchGa4Summary, fetchGscSummary, readCredentials } = require('../../lib/admin/google');
const { checkAllSites } = require('../../lib/admin/sites');
const { isAdminRequest } = require('../../lib/admin/session');

const CACHE_TTL_MS = 5 * 60 * 1000;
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

async function settle(label, run) {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    console.error(`[admin/overview] ${label} failed:`, error?.message);
    return { ok: false, error: (error?.message || 'unknown error').slice(0, 300) };
  }
}

module.exports = async function overview(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return sendJson(response, 405, { error: 'Method not allowed.' });
  }
  if (!isAdminRequest(request)) return sendJson(response, 401, { error: 'Not signed in.' });

  const url = new URL(request.url, 'https://www.futureinsites.com');
  const days = parseDays(url.searchParams.get('days'));

  const cached = cache.get(days);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return sendJson(response, 200, { ...cached.payload, cached: true });
  }

  const propertyId = process.env.GA4_PROPERTY_ID || '';
  const siteUrl = process.env.GSC_SITE_URL || '';
  const hasGoogleKey = Boolean(readCredentials());

  const [ga4, gsc, sites] = await Promise.all([
    hasGoogleKey && propertyId
      ? settle('ga4', () => fetchGa4Summary({ propertyId, days }))
      : { ok: false, error: 'GA4 is not configured (GOOGLE_SERVICE_ACCOUNT_JSON + GA4_PROPERTY_ID).' },
    hasGoogleKey && siteUrl
      ? settle('gsc', () => fetchGscSummary({ siteUrl, days }))
      : { ok: false, error: 'Search Console is not configured (GOOGLE_SERVICE_ACCOUNT_JSON + GSC_SITE_URL).' },
    settle('sites', () => checkAllSites()),
  ]);

  const payload = {
    generatedAt: new Date().toISOString(),
    range: { days },
    configured: {
      google: hasGoogleKey,
      ga4: Boolean(propertyId),
      gsc: Boolean(siteUrl),
    },
    ga4: ga4.ok ? ga4.data : null,
    ga4Error: ga4.ok ? null : ga4.error,
    gsc: gsc.ok ? gsc.data : null,
    gscError: gsc.ok ? null : gsc.error,
    sites: sites.ok ? sites.data : [],
    sitesError: sites.ok ? null : sites.error,
  };

  cache.set(days, { at: Date.now(), payload });
  return sendJson(response, 200, { ...payload, cached: false });
};
