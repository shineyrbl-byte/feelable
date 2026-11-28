// The two on-device models, run in a Web Worker (src/worker.ts) with Transformers.js / ONNX Runtime Web:
//  • Depth Anything V2 Small: how far away each pixel is (relative depth) → the shape of the relief
//  • DETR ResNet-50: which objects are where (80 COCO classes) → what you're touching, the Braille label, the scene description
// Weights download once from the Hugging Face Hub and are cached by the browser. The photo never leaves the device.
import type { Grid } from './tactile.ts';

export const DEPTH_MODEL = 'onnx-community/depth-anything-v2-small';
export const DETECT_MODEL = 'Xenova/detr-resnet-50';

export type Detection = { label: string; score: number; box: { xmin: number; ymin: number; xmax: number; ymax: number } }; // box in 0..1
export type Progress = (what: 'depth' | 'objects', loadedMB: number, totalMB: number) => void;

type Reply = { id?: number; ok?: boolean; error?: string; type?: string; what?: 'depth' | 'objects'; loaded?: number; total?: number; [k: string]: unknown };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: Reply) => void; reject: (e: Error) => void }>();
let onProgress: Progress | undefined;

function call(msg: Record<string, unknown>): Promise<Reply> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const m = e.data;
      if (m.type === 'progress') { onProgress?.(m.what!, m.loaded ?? 0, m.total ?? 0); return; }
      const p = pending.get(m.id!);
      if (!p) return;
      pending.delete(m.id!);
      if (m.ok) p.resolve(m); else p.reject(new Error(m.error));
    };
  }
  const id = nextId++;
  return new Promise<Reply>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, ...msg });
  });
}

export let depthDevice = 'wasm';

export async function loadDepth(cb?: Progress) {
  onProgress = cb;
  depthDevice = String((await call({ type: 'load', what: 'depth' })).device);
}

export async function loadDetector(cb?: Progress) {
  onProgress = cb;
  await call({ type: 'load', what: 'objects' });
}

/** Relative depth, larger = nearer, at the model's output resolution. */
export async function estimateDepth(image: string): Promise<Grid & { ms: number }> {
  const r = await call({ type: 'depth', image });
  depthDevice = String(r.device);
  return { w: r.w as number, h: r.h as number, data: r.data as Float32Array, ms: r.ms as number };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export async function detectObjects(image: string, width: number, height: number, threshold = 0.7): Promise<{ items: Detection[]; ms: number }> {
  const r = await call({ type: 'objects', image, threshold });
  const items = (r.items as Detection[]).map((d) => ({
    label: d.label,
    score: d.score,
    box: { xmin: clamp01(d.box.xmin / width), ymin: clamp01(d.box.ymin / height), xmax: clamp01(d.box.xmax / width), ymax: clamp01(d.box.ymax / height) },
  }));
  return { items, ms: r.ms as number };
}
