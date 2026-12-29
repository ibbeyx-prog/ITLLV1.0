# EveryMVR security notes

Last audit: 26 Dec 2026.

## How the app is built (and why that matters)

EveryMVR is a static web app. Vercel serves only the built files in `envelope/dist`
(one HTML page, one JS file, one CSS file, fonts, icon, manifest, service worker).

- **No server, no API, no database, no accounts.** Your budget lives only in your
  phone's browser storage (`localStorage`). Nothing is sent anywhere.
- So there are **no API keys, admin routes, logins, passwords or endpoints** to attack.
  Rate limiting, CORS rules, server auth and password hashing have nothing to protect
  here. If a backend is ever added, those become required before it goes live.
- The real risk for an app like this is someone getting script onto the page (XSS),
  or your personal money data ending up in the public GitHub repo.

## What is in place

| Area | Status |
|---|---|
| Secrets / API keys | None exist. No `.env` files, no `import.meta.env` secrets. Git history scanned: no keys or tokens. |
| Personal data in git | `.gitignore` blocks `*import*.json`, `*backup*.json`, `*expenses*.csv`, `log.csv`. The one real SMS example in `sms.js` was replaced with a made-up one. |
| XSS | React escapes all text. No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `javascript:` links. Strict Content-Security-Policy blocks any injected or outside script. |
| Input checking | Every change, backup file and stored value is rebuilt by `sanitizeData()` in `store.js`: known fields only, plain text with length limits, finite non-negative amounts, valid dates, no `__proto__` keys. Text boxes have length limits. Backups over 20 MB are refused. `?sms=` links only pre-fill the Add sheet; nothing saves until you tap Save. |
| Security headers | Set in `envelope/vercel.json` (used, because the Vercel Root Directory is `envelope`) and mirrored in the top-level `vercel.json`: CSP, HSTS, X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy no-referrer, Permissions-Policy, COOP, CORP. |
| Third parties | None. Fonts are bundled (no Google Fonts), no analytics, no CDNs. |
| Debug mode | Production build only: no source maps, no console logging, React production mode. |
| Dependencies | React 19, Vite 8, Tailwind 4 (latest). `npm audit`: 0 vulnerabilities. |
| Exposed files | Only the build output is served; `src/`, `package.json`, `.git` and config files are not deployed. |
| Offline | Service worker caches the app shell only, same-origin GET requests only. |

## Things only you can do

- **Protect the phone.** Anyone who can unlock your phone and open the browser can see
  the budget. Use a screen lock.
- **Keep backups private.** A downloaded backup holds all your transactions. Don't
  upload it to GitHub, chats or shared drives.
- **Never paste OTPs** into the app or anywhere else. The app warns if you try.
- **GitHub account:** turn on two-factor authentication, and enable secret scanning and
  Dependabot alerts under the repo's Settings → Code security.

## Checking again

```
cd envelope
npm audit
git log --all -p | grep -iE "api[_-]?key|secret|token|password|BEGIN .*PRIVATE"
```
