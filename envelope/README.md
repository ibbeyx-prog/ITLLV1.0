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

This app lives in the `envelope/` folder of the [ITLLV1.0](https://github.com/ibbeyx-prog/ITLLV1.0) repo. Deploy from the **repo root** (do not set Root Directory to `envelope`); root `vercel.json` already sets:

- Install: `npm install --prefix envelope`
- Build: `npm run build --prefix envelope`
- Output: `envelope/dist`
- Framework: none (`null`)

1. On vercel.com: **Add New → Project → Import** the repo.
2. Leave **Root Directory** empty / repo root.
3. Confirm the commands above (or rely on `vercel.json`).
4. Open the `*.vercel.app` link on your phone and use **Add to Home Screen**.

Or from this folder: `npx vercel --prod`.

## Load your data

Settings → Restore backup → choose `envelope-import.json` (kept out of the repo on purpose so your numbers are never public).
