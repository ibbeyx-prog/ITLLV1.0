# EveryMVR – give every rufiyaa a job

A phone-first, Dave Ramsey–style budget: give every rufiyaa a job, paste bank SMS to log spending, and follow the Baby Steps and debt snowball.

- React + Vite + Tailwind. No backend: data is stored in the browser (localStorage) on each device.
- Back up and restore from **Settings** (JSON file).

## Run locally

```bash
npm install
npm run dev
```

## Deploy to Vercel

This app lives in the `envelope/` folder of the [ITLLV1.0](https://github.com/ibbeyx-prog/ITLLV1.0) repo.

1. On vercel.com: **Add New → Project → Import** the repo.
2. Set **Root Directory** to `envelope` (required — the Vite app is not at the repo root).
3. Keep the defaults (build `npm run build`, output `dist`).
4. Open the `*.vercel.app` link on your phone and use **Add to Home Screen**.

Or from this folder: `npx vercel --prod`.

## Load your data

Settings → Restore backup → choose `envelope-import.json` (kept out of the repo on purpose so your numbers are never public).
