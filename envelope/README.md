# Envelope – zero-based budget

A phone-first, Dave Ramsey–style budget: give every rufiyaa a job, paste bank SMS to log spending, and follow the Baby Steps and debt snowball.

- React + Vite + Tailwind. No backend: data is stored in the browser (localStorage) on each device.
- Back up and restore from **Settings** (JSON file).

## Run locally
    npm install
    npm run dev

## Deploy to Vercel
1. Push this folder to a GitHub repo.
2. On vercel.com: **Add New → Project → Import** the repo. Vercel detects Vite; keep the defaults (build `npm run build`, output `dist`).
3. Open the `*.vercel.app` link on your phone and use **Add to Home Screen**.

Or from this folder: `npx vercel --prod`.

## Load your data
Settings → Restore backup → choose `envelope-import.json` (kept out of the repo on purpose so your numbers are never public).
