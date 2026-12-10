# Admin monitoring dashboard

`/admin` — one page for traffic, search performance, and uptime across every
FutureInSites property. It is a static page plus two serverless routes, so it
adds no npm dependencies to the site.

```
admin.html                 the dashboard (static, styled to site tokens)
api/admin/overview.js      /api/admin/overview?days=7|28|90  (GA4 + GSC + uptime)
api/admin/health.js        /api/admin/health                  (uptime only)
lib/admin/google.js        service-account JWT -> GA4 Data API + Search Console
lib/admin/sites.js         uptime checks, list from ADMIN_SITES_JSON
lib/admin/session.js       server-side session verification, admin workspace only
middleware.ts              gates /admin at the edge (workspace must be 'admin')
```

## 1. Admin password

The dashboard reuses the client-login system with a workspace named `admin`.
Generate a credential and paste the printed line into Vercel:

```bash
node scripts/generate-client-credential.js admin '<a long password>'
```

That prints `CLIENT_WORKSPACE_ADMIN={"salt":"…","hash":"…"}`. `CLIENT_SESSION_SECRET`
must already be set (this is the same secret the client portal uses).

Sign in at `/client-login?workspace=admin&next=/admin`.

## 2. Google access (GA4 + Search Console)

1. Google Cloud console → create a project → enable **Google Analytics Data API**
   and **Google Search Console API** → create a **service account** → add a key
   (JSON). Put the entire JSON file in the `GOOGLE_SERVICE_ACCOUNT_JSON` env var.
2. Copy the service account email (`…@….iam.gserviceaccount.com`):
   - GA4 → Admin → **Property access management** → add that email as **Viewer**.
   - Search Console → Settings → **Users and permissions** → add that email
     (Full or Restricted is enough to read).
3. Set the ids:
   - `GA4_PROPERTY_ID` — Admin → Property settings → **Property ID** (numeric, not `G-…`).
   - `GSC_SITE_URL` — `sc-domain:futureinsites.com` (domain property) or the exact
     URL form shown in Search Console.

Without these the dashboard still renders: it shows uptime and a notice naming
whichever variable is missing.

## 3. Sites monitored

Defaults are FutureInSites, NYC Wine, Spirantix, Hide a Hawk, and Lakeville
Pilates. Override without touching code:

```json
ADMIN_SITES_JSON=[{"name":"NYC Wine","url":"https://www.nycwine.com/"},{"name":"Staging","url":"https://staging.example.com/"}]
```

## 4. Deploy and verify

Merge to the production branch, then:

- `/admin` with no session → 302 to `/client-login?workspace=admin&next=/admin`.
- `/api/admin/overview?days=7` with no cookie → `401 {"error":"Not signed in."}`.
- After signing in → 200 with `configured.google: true` and populated panels.

Responses are cached in-process for 5 minutes per range; **Refresh** bypasses
nothing but re-renders. Uptime checks are live on every call.

## Security notes

- Every API route re-verifies the session cookie server-side; the edge matcher is
  a convenience, not the control.
- The service account is read-only (Analytics + Webmasters read scopes) and never
  reaches the browser — the dashboard only sees the JSON the route returns.
- `/admin` sends `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control:
  private, no-store`.
