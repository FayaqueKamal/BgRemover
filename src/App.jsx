import { useCallback, useEffect, useRef, useState } from 'react';
import { exportBlob, fileToCanvas, loadModel, removeBackground } from './lib/remover.js';

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];
const PRESETS = [
  ['White', '#ffffff'], ['Black', '#000000'], ['Red', '#e5322d'], ['Blue', '#2563eb'],
  ['Green', '#16a34a'], ['Yellow', '#facc15'], ['Grey', '#9ca3af'],
];
const FORMATS = [
  ['png-transparent', 'PNG · transparent'],
  ['png-color', 'PNG · with color'],
  ['jpg-color', 'JPG · with color'],
];

const normalizeHex = (v) => {
  let s = v.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(s) ? '#' + s.toLowerCase() : null;
};

export default function App() {
  const [file, setFile] = useState(null);
  const [source, setSource] = useState(null); // canvas of the original
  const [srcUrl, setSrcUrl] = useState(null);
  const [cutout, setCutout] = useState(null); // canvas with transparent background
  const [phase, setPhase] = useState('empty'); // empty | ready | working | done
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [bg, setBg] = useState(null); // null = transparent
  const [hexText, setHexText] = useState('');
  const [format, setFormat] = useState('png-transparent');
  const [drag, setDrag] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);
  const cutRef = useRef(null);

  // Draw the cutout into the preview canvas once it exists
  useEffect(() => {
    const c = cutRef.current;
    if (!c || !cutout) return;
    c.width = cutout.width; c.height = cutout.height;
    c.getContext('2d').drawImage(cutout, 0, 0);
  }, [cutout, phase]);

  const reset = () => {
    if (srcUrl) URL.revokeObjectURL(srcUrl);
    setFile(null); setSource(null); setSrcUrl(null); setCutout(null);
    setPhase('empty'); setError(''); setBg(null); setHexText(''); setFormat('png-transparent');
  };

  const accept = useCallback(async (f) => {
    if (!f) return;
    if (!ACCEPT.includes(f.type)) { setError('Please choose a JPG, PNG or WEBP image.'); return; }
    setError('');
    try {
      const canvas = await fileToCanvas(f);
      if (srcUrl) URL.revokeObjectURL(srcUrl);
      setFile(f); setSource(canvas); setSrcUrl(URL.createObjectURL(f));
      setCutout(null); setBg(null); setHexText(''); setFormat('png-transparent');
      setPhase('ready');
      loadModel().catch(() => {}); // warm up the model while the person looks at the preview
    } catch {
      setError('That image could not be opened. Try another file.');
    }
  }, [srcUrl]);

  const run = async () => {
    setPhase('working'); setError('');
    try {
      setStatus('Loading AI model…');
      await loadModel((p) => setStatus(`Loading AI model… ${Math.round(p * 100)}%`));
      setStatus('Removing background…');
      await new Promise((r) => setTimeout(r, 30)); // let the UI repaint
      const result = await removeBackground(source);
      setCutout(result); setPhase('done');
    } catch (e) {
      console.error(e);
      setError('Something went wrong while removing the background. Try again or use a smaller image.');
      setPhase('ready');
    }
  };

  const chooseColor = (hex) => {
    setBg(hex); setHexText(hex || '');
    setFormat((f) => (hex ? (f === 'png-transparent' ? 'png-color' : f) : 'png-transparent'));
  };

  const onHex = (v) => {
    setHexText(v);
    const n = normalizeHex(v);
    if (n) { setBg(n); setFormat((f) => (f === 'png-transparent' ? 'png-color' : f)); }
  };

  const download = async () => {
    setSaving(true);
    try {
      const isJpg = format === 'jpg-color';
      const withColor = format !== 'png-transparent';
      const blob = await exportBlob(cutout, { color: withColor ? bg : null, format: isJpg ? 'jpg' : 'png' });
      const base = (file?.name || 'image').replace(/\.[^.]+$/, '');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${base}-no-background.${isJpg ? 'jpg' : 'png'}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch { setError('The download could not be created. Try again.'); }
    setSaving(false);
  };

  const working = phase === 'working';
  const done = phase === 'done';

  return (
    <div className="min-h-screen bg-white font-sans">
      <main className="mx-auto flex max-w-3xl flex-col px-5 pb-16 pt-12 sm:pt-20">
        <header className="mb-10 text-center sm:mb-12">
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">Cut out the background.</h1>
          <p className="mx-auto mt-4 max-w-md text-base text-neutral-500 sm:text-lg">
            It runs on your device. Your photo is never uploaded.
          </p>
        </header>

        {phase === 'empty' && (
          <div
            role="button" tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); accept(e.dataTransfer.files[0]); }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-[2rem] border-2 border-dashed px-6 py-20 text-center transition-all duration-300 sm:py-28 ${
              drag ? 'scale-[1.01] border-accent bg-accent/5' : 'border-neutral-300 hover:border-neutral-400 hover:bg-neutral-50'}`}
          >
            <div className={`mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-neutral-100 transition-transform duration-300 ${drag ? '-translate-y-1' : ''}`}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>
            </div>
            <p className="text-lg font-semibold">Drop an image here</p>
            <p className="mt-1 text-sm text-neutral-500">JPG, PNG or WEBP</p>
            <button type="button" onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}
              className="mt-6 rounded-full bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-black active:scale-95">
              Browse files
            </button>
          </div>
        )}
        <input ref={inputRef} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" className="hidden"
          onChange={(e) => { accept(e.target.files[0]); e.target.value = ''; }} />

        {phase !== 'empty' && (
          <section className="rise">
            <div className="flex justify-center rounded-[2rem] bg-neutral-50 p-3 sm:p-5">
              <div className={`relative inline-block max-w-full overflow-hidden rounded-2xl ${working ? 'sweep' : ''}`}>
                <img src={srcUrl} alt="Your uploaded image" className="block max-h-[60vh] max-w-full select-none" draggable="false" />
                {done && (
                  <div key={cutout?.width + '-' + file?.name} className="wipe absolute inset-0"
                    style={bg ? { backgroundColor: bg } : undefined}>
                    {!bg && <div className="checker absolute inset-0" />}
                    <canvas ref={cutRef} className="absolute inset-0 h-full w-full" aria-label="Image with background removed" />
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1">
              <p className="min-w-0 truncate text-sm text-neutral-500" aria-live="polite">
                {working ? status : file?.name}
              </p>
              <button onClick={reset} disabled={working}
                className="rounded-full px-4 py-2 text-sm font-semibold text-neutral-600 transition hover:bg-neutral-100 disabled:opacity-40">
                Choose another image
              </button>
            </div>

            {phase !== 'done' && (
              <div className="mt-6 flex justify-center">
                <button onClick={run} disabled={working}
                  className="flex min-w-56 items-center justify-center gap-3 rounded-full bg-ink px-8 py-4 text-base font-semibold text-white transition hover:bg-black active:scale-95 disabled:cursor-wait disabled:bg-neutral-700">
                  {working && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
                  {working ? 'Working…' : 'Remove Background'}
                </button>
              </div>
            )}

            {done && (
              <div className="rise mt-8 space-y-8">
                <div>
                  <h2 className="mb-3 text-sm font-semibold">Background</h2>
                  <div className="flex flex-wrap items-center gap-3">
                    <button onClick={() => chooseColor(null)} aria-label="Transparent" title="Transparent"
                      className={`checker h-9 w-9 rounded-full border transition active:scale-90 ${!bg ? 'ring-2 ring-accent ring-offset-2' : 'border-neutral-300'}`} />
                    {PRESETS.map(([name, hex]) => (
                      <button key={hex} onClick={() => chooseColor(hex)} aria-label={name} title={name}
                        style={{ backgroundColor: hex }}
                        className={`h-9 w-9 rounded-full border border-black/10 transition active:scale-90 ${bg === hex ? 'ring-2 ring-accent ring-offset-2' : ''}`} />
                    ))}
                    <label className="relative ml-1 flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-neutral-300 transition hover:bg-neutral-50" title="Pick any color">
                      <span className="sr-only">Pick any color</span>
                      <input type="color" value={bg || '#ffffff'} onChange={(e) => chooseColor(e.target.value)}
                        className="absolute inset-0 h-[200%] w-[200%] -translate-x-1/4 -translate-y-1/4 cursor-pointer opacity-0" />
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                    </label>
                    <input value={hexText} onChange={(e) => onHex(e.target.value)} placeholder="#HEX" maxLength={7} spellCheck="false"
                      aria-label="Hex color"
                      className={`w-28 rounded-full border px-4 py-2 text-sm outline-none transition focus:border-accent ${hexText && !normalizeHex(hexText) ? 'border-red-400' : 'border-neutral-300'}`} />
                  </div>
                </div>

                <div>
                  <h2 className="mb-3 text-sm font-semibold">Download as</h2>
                  <div className="inline-flex max-w-full flex-wrap gap-1 rounded-full bg-neutral-100 p-1">
                    {FORMATS.map(([id, label]) => {
                      const disabled = id !== 'png-transparent' && !bg;
                      return (
                        <button key={id} disabled={disabled} onClick={() => setFormat(id)}
                          title={disabled ? 'Pick a background color first' : undefined}
                          className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                            format === id ? 'bg-white shadow-sm' : 'text-neutral-500 hover:text-ink'} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-neutral-500`}>
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button onClick={download} disabled={saving}
                  className="w-full rounded-full bg-accent px-8 py-4 text-base font-semibold text-white transition hover:brightness-110 active:scale-[.98] disabled:opacity-60 sm:w-auto">
                  {saving ? 'Preparing…' : 'Download'}
                </button>
                <p className="text-xs text-neutral-400">Exports at the original size: {cutout.width} × {cutout.height} px.</p>
              </div>
            )}
          </section>
        )}

        {error && (
          <p role="alert" className="rise mt-6 rounded-2xl bg-red-50 px-5 py-3 text-center text-sm text-red-700">{error}</p>
        )}
      </main>
    </div>
  );
}
