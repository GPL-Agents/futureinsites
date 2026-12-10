// POST /api/subscribe -- monthly landscape update list.
// Stores nothing itself: forwards each signup to the team inbox through Resend,
// and (when RESEND_AUDIENCE_ID is configured) also adds the contact to that
// Resend audience so it can be exported or broadcast to later.
//
// Env: RESEND_API_KEY, SUBMISSIONS_TO (or INQUIRY_TO), INQUIRY_FROM,
//      optional RESEND_AUDIENCE_ID.

const isEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = 8;
const ipHits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const rec = ipHits.get(ip);
  if (!rec || now - rec.start > RATE_WINDOW_MS) { ipHits.set(ip, { start: now, count: 1 }); return false; }
  rec.count += 1;
  return rec.count > RATE_MAX;
}

const ALLOWED = ['models', 'agents', 'infrastructure', 'applications', 'governance'];
const LABELS = {
  models: 'Models and labs',
  agents: 'Agents and automation',
  infrastructure: 'Infrastructure and tooling',
  applications: 'Business applications',
  governance: 'Governance and risk',
};

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') { res.setHeader('Allow', 'POST'); return res.status(204).end(); }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  // Honeypot: silently accept and drop.
  if (body.website || body.fax) return res.status(200).json({ ok: true });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ ok: false, error: 'Too many requests. Try again later.' });

  const email = (body.email || '').toString().trim().toLowerCase().slice(0, 200);
  if (!isEmail(email)) return res.status(400).json({ ok: false, error: 'A valid email is required.' });

  const cats = Array.isArray(body.categories) ? body.categories : [];
  const categories = [...new Set(cats.map(c => String(c).toLowerCase().trim()).filter(c => ALLOWED.includes(c)))];
  const source = (body.source || 'landscape-inline').toString().slice(0, 40);
  const page = (body.page || '/landscape').toString().slice(0, 200);

  const key = process.env.RESEND_API_KEY;
  const to = process.env.SUBMISSIONS_TO || process.env.INQUIRY_TO;
  const from = process.env.INQUIRY_FROM || 'FutureInSites <forms@futureinsites.com>';
  if (!key) { console.error('subscribe: RESEND_API_KEY missing'); return res.status(500).json({ ok: false, error: 'Mail not configured.' }); }

  const labelList = categories.length ? categories.map(c => LABELS[c] || c).join(', ') : '(none selected)';
  const audienceId = process.env.RESEND_AUDIENCE_ID;

  try {
    if (audienceId) {
      const cRes = await fetch('https://api.resend.com/audiences/' + encodeURIComponent(audienceId) + '/contacts', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, unsubscribed: false }),
      });
      if (!cRes.ok) console.error('subscribe: audience add failed', cRes.status, (await cRes.text()).slice(0, 200));
    }

    const text = [
      'New landscape subscriber',
      '',
      'Email: ' + email,
      'Interests: ' + labelList,
      'Form: ' + source,
      'Page: ' + page,
      'Time: ' + new Date().toISOString(),
    ].join('\n');

    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: email,
        subject: 'Landscape subscriber: ' + email,
        text,
      }),
    });
    if (!r.ok) {
      console.error('subscribe: resend failed', r.status, (await r.text()).slice(0, 300));
      return res.status(502).json({ ok: false, error: 'Could not record signup. Please try again.' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('subscribe: threw', err && err.message);
    return res.status(500).json({ ok: false, error: 'Could not record signup. Please try again.' });
  }
};
