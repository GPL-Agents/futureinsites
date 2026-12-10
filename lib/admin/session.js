'use strict';

// Server-side verification of the client session cookie.
//
// Middleware.ts already gates /admin at the edge; every API route re-checks
// here so a matcher change can never expose analytics data.

const crypto = require('node:crypto');

const COOKIE_NAME = '__Host-fis_client_session';
const ADMIN_WORKSPACE = 'admin';

function readCookie(cookieHeader, name = COOKIE_NAME) {
  if (typeof cookieHeader !== 'string') return '';
  for (const item of cookieHeader.split(';')) {
    const separator = item.indexOf('=');
    if (separator < 0) continue;
    if (item.slice(0, separator).trim() === name) return item.slice(separator + 1).trim();
  }
  return '';
}

function loadSecret(raw = process.env.CLIENT_SESSION_SECRET) {
  if (!raw || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const secret = Buffer.from(raw, 'base64url');
  return secret.length >= 32 ? secret : null;
}

function verifySessionToken(token, options = {}) {
  const secret = loadSecret(options.secret);
  if (!secret || typeof token !== 'string') return { ok: false, workspace: '' };

  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, workspace: '' };
  const [payloadPart, signaturePart] = parts;

  const expected = crypto.createHmac('sha256', secret).update(payloadPart).digest('base64url');
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signaturePart);
  if (expectedBuffer.length !== actualBuffer.length) return { ok: false, workspace: '' };
  if (!crypto.timingSafeEqual(expectedBuffer, actualBuffer)) return { ok: false, workspace: '' };

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, workspace: '' };
  }

  const now = Math.floor((options.now ?? Date.now()) / 1000);
  if (payload?.v !== 1 || typeof payload.w !== 'string') return { ok: false, workspace: '' };
  if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp)) return { ok: false, workspace: '' };
  if (payload.iat > now + 60 || payload.exp <= now) return { ok: false, workspace: '' };

  return { ok: true, workspace: payload.w };
}

function isAdminRequest(request) {
  const token = readCookie(request?.headers?.cookie);
  if (!token) return false;
  const result = verifySessionToken(token);
  return result.ok && result.workspace === ADMIN_WORKSPACE;
}

module.exports = {
  ADMIN_WORKSPACE,
  COOKIE_NAME,
  isAdminRequest,
  readCookie,
  verifySessionToken,
};
