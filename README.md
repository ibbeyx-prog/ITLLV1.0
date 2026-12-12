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

Import this GitHub repo with **Root Directory** left at the repo root. Project settings come from root `vercel.json`:

- Install: `npm install --prefix envelope`
- Build: `npm run build --prefix envelope`
- Output: `envelope/dist`
- Framework: none (`null`)

Or from the app folder: `cd envelope && npx vercel --prod`.
