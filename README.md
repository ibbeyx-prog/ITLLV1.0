# ITLLV1.0

Client-only zero-based budget app (**Envelope**) for the Maldives (MVR). No backend — data stays in the browser (`localStorage`).

## Layout

- `envelope/` — Vite + React + Tailwind app (this is what you run and deploy)

## Run locally

```bash
cd envelope
npm install
npm run dev
```

Build:

```bash
cd envelope
npm run build
```

Optional single-file build: `npm run build:single` (output in `envelope/dist-single`).

## Deploy to Vercel

**Preferred:** leave **Root Directory** blank (repo root / `.`). Use the root `vercel.json` only:

- Install: `npm install --prefix envelope`
- Build: `npm run build --prefix envelope`
- Output: `envelope/dist`
- Framework: none (`null`)

In the Vercel project → **Settings → General → Root Directory**, clear any value (do **not** set it to `envelope`). If Root Directory is `envelope` while root `vercel.json` still uses `--prefix envelope`, the build looks for `envelope/envelope/package.json` and fails.

**Alternative:** if you insist on Root Directory = `envelope`, rely on `envelope/vercel.json` (`npm install` / `npm run build` / `dist`) and ignore root `vercel.json`. Preferred path is still blank Root Directory + root `vercel.json`.

Or from the app folder: `cd envelope && npx vercel --prod`.
