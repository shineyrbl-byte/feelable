// Runs both models off the main thread, so the page stays responsive (object detection on CPU takes seconds).
import { pipeline, env, type DepthEstimationPipeline, type ObjectDetectionPipeline } from '@huggingface/transformers';

env.allowLocalModels = false;

const DEPTH_MODEL = 'onnx-community/depth-anything-v2-small';
const DETECT_MODEL = 'Xenova/detr-resnet-50';

type In =
  | { id: number; type: 'load'; what: 'depth' | 'objects' }
  | { id: number; type: 'depth'; image: string }
  | { id: number; type: 'objects'; image: string; threshold: number };

let depthP: Promise<DepthEstimationPipeline> | null = null;
let detectP: Promise<ObjectDetectionPipeline> | null = null;
let depthDevice = 'wasm';

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

async function retry<T>(make: () => Promise<T>, tries = 3): Promise<T> {
  let err: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await make(); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  throw err;
}

function tracker(what: 'depth' | 'objects') {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status !== 'progress' || !p.file) return;
    files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
    let l = 0, t = 0;
    for (const f of files.values()) { l += f.loaded; t += f.total; }
    post({ type: 'progress', what, loaded: l / 1e6, total: t / 1e6 });
  };
}

async function hasWebGPU() {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
    return !!(nav.gpu && (await nav.gpu.requestAdapter()));
  } catch { return false; }
}

function loadDepth() {
  depthP ??= (async () => {
    const make = (device: 'webgpu' | 'wasm') =>
      pipeline('depth-estimation', DEPTH_MODEL, { device, dtype: device === 'webgpu' ? 'fp16' : 'q8', progress_callback: tracker('depth') }) as Promise<DepthEstimationPipeline>;
    if (await hasWebGPU()) {
      try { const p = await retry(() => make('webgpu')); depthDevice = 'webgpu'; return p; } catch (e) { console.warn('WebGPU depth failed, using CPU', e); }
    }
    depthDevice = 'wasm';
    return retry(() => make('wasm'));
  })();
  depthP.catch(() => { depthP = null; });
  return depthP;
}

function loadDetector() {
  detectP ??= retry(() => pipeline('object-detection', DETECT_MODEL, { device: 'wasm', dtype: 'q8', progress_callback: tracker('objects') }) as Promise<ObjectDetectionPipeline>);
  detectP.catch(() => { detectP = null; });
  return detectP;
}

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      await (m.what === 'depth' ? loadDepth() : loadDetector());
      post({ id: m.id, ok: true, device: depthDevice });
    } else if (m.type === 'depth') {
      const model = await loadDepth();
      const t = performance.now();
      const out = (await model(m.image)) as unknown as { predicted_depth: { dims: number[]; data: Float32Array } };
      const d = out.predicted_depth;
      const [h, w] = d.dims.slice(-2) as [number, number];
      const data = Float32Array.from(d.data);
      (self as unknown as Worker).postMessage({ id: m.id, ok: true, w, h, data, ms: performance.now() - t, device: depthDevice }, [data.buffer]);
    } else {
      const model = await loadDetector();
      const t = performance.now();
      const items = await model(m.image, { threshold: m.threshold });
      post({ id: m.id, ok: true, items, ms: performance.now() - t });
    }
  } catch (err) {
    post({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
