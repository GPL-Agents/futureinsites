'use strict';

// GET /api/admin/health -- uptime only, cheap enough to poll every 30s.

const { checkAllSites } = require('../../lib/admin/sites');
const { isAdminRequest } = require('../../lib/admin/session');

function sendJson(response, status, body) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'private, no-store');
  response.end(JSON.stringify(body));
}

module.exports = async function health(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return sendJson(response, 405, { error: 'Method not allowed.' });
  }
  if (!isAdminRequest(request)) return sendJson(response, 401, { error: 'Not signed in.' });

  try {
    const sites = await checkAllSites();
    return sendJson(response, 200, { generatedAt: new Date().toISOString(), sites });
  } catch (error) {
    console.error('[admin/health] failed:', error?.message);
    return sendJson(response, 500, { error: 'Uptime checks failed.' });
  }
};
