// Copies the ONNX Runtime WebAssembly files into public/ort so the site is fully self-hosted.
import { cpSync, mkdirSync } from 'node:fs';
const src = 'node_modules/onnxruntime-web/dist/';
mkdirSync('public/ort', { recursive: true });
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) cpSync(src + f, 'public/ort/' + f);
