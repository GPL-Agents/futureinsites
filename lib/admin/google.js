'use strict';

// Google service-account auth for the admin dashboard.
//
// No googleapis dependency: a service account is a JWT grant and two REST
// calls. Keeping it here means the monitoring page adds zero npm packages to a
// site that ships static HTML.
//
// Required env:
//   GOOGLE_SERVICE_ACCOUNT_JSON  the whole service-account key file, as JSON
//   GA4_PROPERTY_ID              numeric property id (Admin > Property settings)
//   GSC_SITE_URL                 e.g. sc-domain:futureinsites.com
//
// The service-account email must be added as Viewer in GA4 (Property access
// management) and as a user on the Search Console property, otherwise both
// APIs answer 403 while the token call succeeds.

const crypto = require('node:crypto');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GA4_ENDPOINT = 'https://analyticsdata.googleapis.com/v1beta';
const GSC_ENDPOINT = 'https://searchconsole.googleapis.com/webmasters/v3';
const SCOPES = [
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/webmasters.readonly',
].join(' ');
const HTTP_TIMEOUT_MS = 12000;

let cachedToken = null; // { value, expiresAt }

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

function readCredentials(raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.');
  }
  return parsed;
}

// Exported for tests: deterministic given `now`.
function buildJwt({ clientEmail, privateKey, scope = SCOPES, now = Math.floor(Date.now() / 1000) }) {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: clientEmail,
    scope,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  }));
  const signingInput = `${header}.${claims}`;
  const signature = crypto.createSign('RSA-SHA256').update(signingInput).sign(privateKey).toString('base64url');
  return `${signingInput}.${signature}`;
}

async function getAccessToken(credentials = readCredentials()) {
  if (!credentials) throw new Error('Google service account is not configured.');
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > nowSeconds) return cachedToken.value;

  const assertion = buildJwt({
    clientEmail: credentials.client_email,
    privateKey: credentials.private_key,
  });

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.error_description || payload.error || `HTTP ${response.status}`;
    throw new Error(`Google token request failed: ${detail}`);
  }

  cachedToken = {
    value: payload.access_token,
    expiresAt: nowSeconds + Number(payload.expires_in || 3600),
  };
  return cachedToken.value;
}

function resetTokenCache() {
  cachedToken = null;
}

async function googlePost(url, body, token) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.error?.message || `HTTP ${response.status}`;
    throw new Error(message);
  }
  return payload;
}

// GA4 Data API -------------------------------------------------------------

function metricValue(row, index) {
  const raw = row?.metricValues?.[index]?.value;
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? numeric : 0;
}

function dimensionValue(row, index = 0) {
  return row?.dimensionValues?.[index]?.value || '';
}

async function ga4Report({ propertyId, startDate, endDate, dimensions = [], metrics, limit, orderBy }) {
  if (!propertyId) throw new Error('GA4_PROPERTY_ID is not configured.');
  const token = await getAccessToken();
  const body = {
    dateRanges: [{ startDate, endDate }],
    metrics: metrics.map((name) => ({ name })),
  };
  if (dimensions.length) body.dimensions = dimensions.map((name) => ({ name }));
  if (limit) body.limit = String(limit);
  if (orderBy) body.orderBy = orderBy;

  return googlePost(`${GA4_ENDPOINT}/properties/${encodeURIComponent(propertyId)}:runReport`, body, token);
}

async function fetchGa4Summary({ propertyId, days = 7, now = new Date() }) {
  const endDate = isoDate(now);
  const startDate = isoDate(new Date(now.getTime() - (days - 1) * 86400000));

  const [totals, pages, channels] = await Promise.all([
    ga4Report({
      propertyId,
      startDate,
      endDate,
      metrics: ['activeUsers', 'sessions', 'screenPageViews', 'averageSessionDuration', 'engagementRate'],
    }),
    ga4Report({
      propertyId,
      startDate,
      endDate,
      dimensions: ['pagePath'],
      metrics: ['screenPageViews', 'activeUsers'],
      limit: 10,
      orderBy: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
    }),
    ga4Report({
      propertyId,
      startDate,
      endDate,
      dimensions: ['sessionDefaultChannelGroup'],
      metrics: ['sessions'],
      limit: 8,
      orderBy: [{ metric: { metricName: 'sessions' }, desc: true }],
    }),
  ]);

  const totalRow = totals?.rows?.[0];
  return {
    range: { startDate, endDate, days },
    users: Math.round(metricValue(totalRow, 0)),
    sessions: Math.round(metricValue(totalRow, 1)),
    pageviews: Math.round(metricValue(totalRow, 2)),
    avgSessionSeconds: Math.round(metricValue(totalRow, 3)),
    engagementRate: Number((metricValue(totalRow, 4) * 100).toFixed(1)),
    topPages: (pages?.rows || []).map((row) => ({
      path: dimensionValue(row) || '/',
      views: Math.round(metricValue(row, 0)),
      users: Math.round(metricValue(row, 1)),
    })),
    channels: (channels?.rows || []).map((row) => ({
      channel: dimensionValue(row) || '(not set)',
      sessions: Math.round(metricValue(row, 0)),
    })),
  };
}

// Search Console -----------------------------------------------------------

async function gscQuery({ siteUrl, startDate, endDate, dimensions = [], rowLimit = 10 }) {
  if (!siteUrl) throw new Error('GSC_SITE_URL is not configured.');
  const token = await getAccessToken();
  const url = `${GSC_ENDPOINT}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  return googlePost(url, { startDate, endDate, dimensions, rowLimit }, token);
}

async function fetchGscSummary({ siteUrl, days = 7, now = new Date() }) {
  const endDate = isoDate(now);
  const startDate = isoDate(new Date(now.getTime() - (days - 1) * 86400000));

  const [totals, queries, pages] = await Promise.all([
    gscQuery({ siteUrl, startDate, endDate, dimensions: [], rowLimit: 1 }),
    gscQuery({ siteUrl, startDate, endDate, dimensions: ['query'], rowLimit: 10 }),
    gscQuery({ siteUrl, startDate, endDate, dimensions: ['page'], rowLimit: 5 }),
  ]);

  const row = totals?.rows?.[0] || {};
  const round = (value, digits = 0) => Number(Number(value || 0).toFixed(digits));

  return {
    range: { startDate, endDate, days },
    clicks: round(row.clicks),
    impressions: round(row.impressions),
    ctr: round((row.ctr || 0) * 100, 1),
    position: round(row.position, 1),
    topQueries: (queries?.rows || []).map((item) => ({
      query: item.keys?.[0] || '',
      clicks: round(item.clicks),
      impressions: round(item.impressions),
      position: round(item.position, 1),
    })),
    topPages: (pages?.rows || []).map((item) => ({
      page: item.keys?.[0] || '',
      clicks: round(item.clicks),
      impressions: round(item.impressions),
      position: round(item.position, 1),
    })),
  };
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

module.exports = {
  buildJwt,
  fetchGa4Summary,
  fetchGscSummary,
  getAccessToken,
  isoDate,
  readCredentials,
  resetTokenCache,
};
