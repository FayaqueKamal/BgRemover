# AI Background Remover

Upload → Remove Background → Choose color → Download. 100% in the browser: React + Vite + Tailwind + ONNX Runtime Web.
No backend, no API keys, no tracking. Images never leave the device.

## Run locally
    npm install
    npm run dev        # http://localhost:5173

## Build
    npm run build      # static site in dist/
    npm run preview

The build uses relative paths (`base: './'`), so `dist/` works from any URL or sub-folder.

## Deploy
- **GitHub Pages**: push to a repo on branch `main`, then Settings → Pages → Source: **GitHub Actions**.
  The included `.github/workflows/deploy.yml` builds and publishes automatically.
- **Cloudflare Pages**: connect the repo, build command `npm run build`, output directory `dist`.
- **Any static host**: upload the contents of `dist/`.

## Model and licences
- Model: `public/models/silueta.onnx` (43 MB, compact U²-Net) from the rembg releases.
- U²-Net is Apache-2.0, rembg is MIT: free and commercial use allowed. See `public/models/LICENSE.md`.
- ONNX Runtime Web is MIT. Its WASM files are copied to `public/ort/` automatically by `npm run dev` / `build`.

## How it works
`src/lib/remover.js` resizes the image to 320×320, runs the model with ONNX Runtime Web (WASM), upscales the
mask to the original size and uses it as the alpha channel of the original full-resolution pixels.
Background colors are shown live with CSS (no re-run); downloads are composed on a canvas at the original size.
Images over 25 megapixels are scaled down to stay within browser canvas limits.
# BgRemover
