'use strict';

// Vercel Web Analytics queries -- first-party, cookieless, server-side counts.
//
// This is the accurate number for a site we host: the hit is recorded by
// Vercel when the page is served, so no cookie banner, adblocker, or consent
// choice can drop it. GA4 is the undercounting one and is deliberately not
// used here.
//
// Env: VERCEL_TOKEN, VERCEL_TEAM_ID (optional), VERCEL_PROJECT_ID

const API = 'https://api.vercel.com';
const TIMEOUT_MS = 12000;

function readConfig(env = process.env) {
  return {
    token: env.VERCEL_TOKEN || '',
    teamId: env.VERCEL_TEAM_ID || 'team_8jhfDBoZk8HXQh0QM82rADbk',
    projectId: env.VERCEL_PROJECT_ID || 'prj_aCqJedH3XmEwHs8qWvof4HrkmLmh',
  };
}

async function query(path, params, { token, teamId } = readConfig()) {
  if (!token) throw new Error('VERCEL_TOKEN is not configured.');
  const url = new URL(`${API}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  if (teamId) url.searchParams.set('teamId', teamId);

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Vercel API ${response.status}`);
  }
  return payload;
}

function range(days, now = new Date()) {
  const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const since = new Date(until.getTime() - days * 86400000);
  return { since: since.toISOString(), until: until.toISOString() };
}

async function fetchAnalytics({ days = 7, config = readConfig(), now = new Date() } = {}) {
  const { since, until } = range(days, now);
  const base = { projectId: config.projectId, since, until };

  const [totals, daily, routes, referrers, devices, countries] = await Promise.all([
    query('/v1/query/web-analytics/visits/count', base, config),
    query('/v1/query/web-analytics/visits/aggregate', { ...base, by: 'day', limit: days }, config),
    query('/v1/query/web-analytics/visits/aggregate', { ...base, by: 'route', limit: 10 }, config),
    query('/v1/query/web-analytics/visits/aggregate', { ...base, by: 'referrerHostname', limit: 8 }, config),
    query('/v1/query/web-analytics/visits/aggregate', { ...base, by: 'deviceType', limit: 5 }, config),
    query('/v1/query/web-analytics/visits/aggregate', { ...base, by: 'country', limit: 8 }, config),
  ]);

  const rows = (payload) => (Array.isArray(payload?.data) ? payload.data : []);

  return {
    range: { days, since, until },
    visitors: totals?.data?.visitors ?? 0,
    pageviews: totals?.data?.pageviews ?? 0,
    daily: rows(daily).map((row) => ({
      day: row.timestamp || row.day || row.key || '',
      visitors: row.visitors ?? 0,
      pageviews: row.pageviews ?? 0,
    })),
    topPages: rows(routes).map((row) => ({
      route: row.route || row.key || '/',
      visitors: row.visitors ?? 0,
      pageviews: row.pageviews ?? 0,
    })),
    referrers: rows(referrers).map((row) => ({
      host: row.referrerHostname || row.key || '(direct)',
      visitors: row.visitors ?? 0,
    })),
    devices: rows(devices).map((row) => ({
      device: row.deviceType || row.key || 'unknown',
      visitors: row.visitors ?? 0,
    })),
    countries: rows(countries).map((row) => ({
      country: row.country || row.key || 'unknown',
      visitors: row.visitors ?? 0,
    })),
  };
}

module.exports = { fetchAnalytics, range, readConfig };
