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

Import this GitHub repo, then set **Root Directory** to `envelope`. Keep the Vite defaults (`npm run build`, output `dist`).

Or from the app folder: `cd envelope && npx vercel --prod`.
