import * as ort from 'onnxruntime-web';

/*
 * Model: "silueta" (a compact U²-Net variant, 43 MB) as distributed by the rembg project.
 *   U²-Net  — Apache License 2.0 — https://github.com/xuebinqin/U-2-Net
 *   rembg   — MIT License        — https://github.com/danielgatis/rembg
 * Both permit commercial use and redistribution. See public/models/LICENSE.md.
 */
const MODEL_URL = new URL('models/silueta.onnx', document.baseURI).href;
const SIZE = 320;
const MAX_PIXELS = 25_000_000; // keeps canvas memory within browser limits

// Everything is served from this site: no CDN, no network calls besides our own files.
ort.env.wasm.wasmPaths = new URL('ort/', document.baseURI).href;
ort.env.wasm.numThreads = 1; // multi-threading needs cross-origin isolation, which static hosts can't set
ort.env.wasm.proxy = false; // the proxy worker re-evaluates the whole bundle, which breaks under Vite

let sessionPromise = null;

/** Downloads (once) and initialises the model. Safe to call repeatedly. */
export function loadModel(onProgress = () => {}) {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const res = await fetch(MODEL_URL);
      if (!res.ok) throw new Error('Could not load the AI model.');
      const total = Number(res.headers.get('content-length')) || 0;
      const reader = res.body.getReader();
      const chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        if (total) onProgress(got / total);
      }
      const buf = new Uint8Array(got);
      let o = 0;
      for (const c of chunks) { buf.set(c, o); o += c.length; }
      return ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    })().catch((e) => { sessionPromise = null; throw e; });
  }
  return sessionPromise;
}

/** Decodes a File into a canvas at (up to) full resolution, honouring EXIF orientation. */
export async function fileToCanvas(file) {
  const bmp = await createImageBitmap(file);
  let w = bmp.width, h = bmp.height;
  const k = Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)));
  w = Math.round(w * k); h = Math.round(h * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return c;
}

const smooth = (m) => {
  const t = Math.min(1, Math.max(0, (m - 0.12) / 0.76));
  return t * t * (3 - 2 * t);
};

/** Returns a new canvas with the same size as `src` and a transparent background. */
export async function removeBackground(src) {
  const session = await loadModel();
  const W = src.width, H = src.height;

  // 1) Pre-process: squash to 320×320 on white, scale by max, ImageNet normalisation (as rembg does)
  const small = document.createElement('canvas');
  small.width = small.height = SIZE;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.fillStyle = '#fff';
  sctx.fillRect(0, 0, SIZE, SIZE);
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(src, 0, 0, SIZE, SIZE);
  const px = sctx.getImageData(0, 0, SIZE, SIZE).data;
  let max = 1;
  for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  const plane = SIZE * SIZE;
  const input = new Float32Array(3 * plane);
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    for (let c = 0; c < 3; c++) input[c * plane + p] = (px[i + c] / max - mean[c]) / std[c];
  }

  // 2) Run the model
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  const raw = out[session.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < raw.length; i++) { lo = Math.min(lo, raw[i]); hi = Math.max(hi, raw[i]); }
  const range = hi - lo || 1;

  // 3) Upscale the 320×320 mask to the full image size with smooth interpolation
  const mask = document.createElement('canvas');
  mask.width = mask.height = SIZE;
  const mctx = mask.getContext('2d');
  const mimg = mctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < plane; i++) {
    const v = ((raw[i] - lo) / range) * 255;
    mimg.data[i * 4] = v; mimg.data[i * 4 + 3] = 255;
  }
  mctx.putImageData(mimg, 0, 0);
  const big = document.createElement('canvas');
  big.width = W; big.height = H;
  const bctx = big.getContext('2d', { willReadFrequently: true });
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(mask, 0, 0, W, H);
  const m = bctx.getImageData(0, 0, W, H).data;

  // 4) Apply the mask as alpha to the ORIGINAL full-resolution pixels (colours are never altered)
  const out2 = document.createElement('canvas');
  out2.width = W; out2.height = H;
  const octx = out2.getContext('2d', { willReadFrequently: true });
  octx.drawImage(src, 0, 0);
  const img = octx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.round(d[i + 3] * smooth(m[i] / 255));
  octx.putImageData(img, 0, 0);
  return out2;
}

/** Builds the file to download. `color` null = transparent. */
export function exportBlob(cutout, { color, format }) {
  const c = document.createElement('canvas');
  c.width = cutout.width; c.height = cutout.height;
  const ctx = c.getContext('2d');
  if (color) { ctx.fillStyle = color; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(cutout, 0, 0);
  const type = format === 'jpg' ? 'image/jpeg' : 'image/png';
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Export failed.'))), type, 0.95));
}
