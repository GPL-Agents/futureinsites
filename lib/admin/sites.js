'use strict';

// Uptime checks for the properties listed in ADMIN_SITES_JSON.
//
// No credentials needed: each entry is fetched over the public internet and
// measured. That is deliberately the part of the dashboard that keeps working
// when a Google token expires or a property id is wrong.

const DEFAULT_SITES = [
  { name: 'FutureInSites', url: 'https://www.futureinsites.com/' },
  { name: 'NYC Wine', url: 'https://www.nycwine.com/' },
  { name: 'Spirantix', url: 'https://spirantix.com/' },
  { name: 'Hide a Hawk', url: 'https://hideahawk.com/' },
  { name: 'Lakeville Pilates', url: 'https://lakevillepilates-site.vercel.app/' },
];

const TIMEOUT_MS = 9000;

function normalizeSites(raw = process.env.ADMIN_SITES_JSON) {
  if (!raw) return DEFAULT_SITES;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('ADMIN_SITES_JSON is not valid JSON.');
  }
  if (!Array.isArray(parsed)) throw new Error('ADMIN_SITES_JSON must be an array.');

  const sites = [];
  for (const entry of parsed) {
    if (!entry || typeof entry.url !== 'string') continue;
    let url;
    try {
      url = new URL(entry.url);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    sites.push({
      name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 60) : url.host,
      url: url.toString(),
    });
  }
  return sites.length ? sites : DEFAULT_SITES;
}

async function checkSite(site) {
  const started = Date.now();
  let status = 0;
  let ok = false;
  let note = '';

  try {
    const response = await fetch(site.url, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'FutureInSites-Monitor/1.0 (+https://www.futureinsites.com)' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    ok = status >= 200 && status < 400;
    if (!ok) note = `HTTP ${status}`;
    // Drain so the socket is released and the timing includes first byte only.
    await response.body?.cancel?.();
  } catch (error) {
    note = error?.name === 'TimeoutError' ? 'timeout' : (error?.message || 'request failed').slice(0, 120);
  }

  return {
    name: site.name,
    url: site.url,
    ok,
    status,
    ms: Date.now() - started,
    note,
  };
}

async function checkAllSites(sites = normalizeSites()) {
  return Promise.all(sites.map((site) => checkSite(site)));
}

module.exports = { DEFAULT_SITES, checkAllSites, checkSite, normalizeSites };
