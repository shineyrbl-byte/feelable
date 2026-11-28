// The two on-device models. Both run in the browser with Transformers.js (ONNX Runtime Web):
//  • Depth Anything V2 Small: how far away each pixel is (relative depth) → the shape of the relief
//  • DETR ResNet-50: which objects are where (80 COCO classes) → what you're touching, the Braille label, the scene description
// Weights download once from the Hugging Face Hub and are cached by the browser. The photo never leaves the device.
import { pipeline, env, RawImage, type DepthEstimationPipeline, type ObjectDetectionPipeline } from '@huggingface/transformers';
import type { Grid } from './tactile.ts';

env.allowLocalModels = false;

export const DEPTH_MODEL = 'onnx-community/depth-anything-v2-small';
export const DETECT_MODEL = 'Xenova/detr-resnet-50';

export type Detection = { label: string; score: number; box: { xmin: number; ymin: number; xmax: number; ymax: number } }; // box in 0..1
export type Progress = (what: 'depth' | 'objects', loadedMB: number, totalMB: number) => void;

let depthP: Promise<DepthEstimationPipeline> | null = null;
let detectP: Promise<ObjectDetectionPipeline> | null = null;

const webgpu = async () => {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
    return !!(nav.gpu && (await nav.gpu.requestAdapter()));
  } catch { return false; }
};

/** Model files are big; on a flaky connection one failed request shouldn't end the session. */
async function retry<T>(make: () => Promise<T>, tries = 3): Promise<T> {
  let err: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await make(); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  throw err;
}

function tracker(what: 'depth' | 'objects', cb?: Progress) {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status !== 'progress' || !p.file) return;
    files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
    let l = 0, t = 0;
    for (const f of files.values()) { l += f.loaded; t += f.total; }
    cb?.(what, l / 1e6, t / 1e6);
  };
}

export function loadDepth(cb?: Progress) {
  depthP ??= (async () => {
    const gpu = await webgpu();
    const make = (device: 'webgpu' | 'wasm') =>
      pipeline('depth-estimation', DEPTH_MODEL, { device, dtype: device === 'webgpu' ? 'fp16' : 'q8', progress_callback: tracker('depth', cb) }) as Promise<DepthEstimationPipeline>;
    if (gpu) { try { return await retry(() => make('webgpu')); } catch (e) { console.warn('WebGPU depth failed, using CPU', e); } }
    return retry(() => make('wasm'));
  })();
  depthP.catch(() => { depthP = null; });
  return depthP;
}

export function loadDetector(cb?: Progress) {
  detectP ??= retry(() => pipeline('object-detection', DETECT_MODEL, { device: 'wasm', dtype: 'q8', progress_callback: tracker('objects', cb) }) as Promise<ObjectDetectionPipeline>);
  detectP.catch(() => { detectP = null; });
  return detectP;
}

/** Relative depth, larger = nearer, at the model's output resolution. */
export async function estimateDepth(img: RawImage | string): Promise<Grid & { ms: number }> {
  const model = await loadDepth();
  const t = performance.now();
  const out = (await model(img)) as unknown as { predicted_depth: { dims: number[]; data: Float32Array } };
  const d = out.predicted_depth;
  const [h, w] = d.dims.slice(-2) as [number, number];
  return { w, h, data: Float32Array.from(d.data), ms: performance.now() - t };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export async function detectObjects(img: RawImage | string, width: number, height: number, threshold = 0.7): Promise<{ items: Detection[]; ms: number }> {
  const model = await loadDetector();
  const t = performance.now();
  const raw = (await model(img, { threshold })) as unknown as Detection[];
  const items = raw.map((d) => ({
    label: d.label,
    score: d.score,
    box: { xmin: clamp01(d.box.xmin / width), ymin: clamp01(d.box.ymin / height), xmax: clamp01(d.box.xmax / width), ymax: clamp01(d.box.ymax / height) },
  }));
  return { items, ms: performance.now() - t };
}

export { RawImage };
