# 🖐️ Feelable

**Turn any photo into something you can touch.**

> ✅ **Submitted to AI OpenBuild 2026** on 29 Nov 2026. Judges: open the [live app](https://feelable.vercel.app) and tap a sample photo (the first visit downloads about 70–95 MB of models, cached afterwards), or watch the [1:32 demo](https://youtu.be/L5pQwsOxcV4). Quick links: [the AI](#the-ai) · [inputs and outputs](#representative-inputs-and-outputs) · [testing](#testing) · [limitations](#limitations-and-failure-cases) · [credits](#built-with) · [team](#team).

**Try it → https://feelable.vercel.app** (free, no account; works best in Chrome or Edge)

**▶️ Demo video (1:32) → https://youtu.be/L5pQwsOxcV4**

Feelable uses two on-device AI models to turn a photo into a **tactile relief**. You can 3D-print it, with a Braille label on the base. Or you can **feel it right now** on your phone: drag a finger across the picture and the pitch rises as things get nearer, outlines click, the phone buzzes when you step up a level, and object names are spoken.

Everything runs in the browser. The photo is never uploaded, and there's no account or API key.

Built for **AI OpenBuild 2026**.

![Feelable: photo, touch map, printable relief](docs/gallery/1-cover.png)

## Gallery

| | |
|---|---|
| ![Two AI models combined](docs/gallery/2-two-ai-models.png) | ![Feel it now](docs/gallery/3-feel-it-now.png) |
| ![Make it real](docs/gallery/4-make-it-real.png) | ![Honest failure case](docs/gallery/6-honest-failure.png) |

## Who it's for

- **Blind and low-vision people** who want to know what's *in* a photo (the family picture, the pet, the room), not just hear a one-line caption.
- **Teachers of visually impaired students, librarians and makerspaces**, who make tactile graphics by hand today, slowly and expensively.
- **Sighted people** sharing a photo with someone who can't see it.

A caption says "a dog in a car". Feelable lets you find where the dog is, which way it's facing, how it sits in front of the seat, and where the window frame cuts across.

## What it does

1. **Choose a photo** (camera, file, drag-and-drop, or a sample).
2. **Depth:** Depth Anything V2 estimates how far away every pixel is.
3. **Objects:** DETR finds and names people, animals and everyday things.
4. **Made for fingers:** the depth map is reshaped for touch, not sight:
   - smoothing, so surface texture doesn't read as noise
   - **a few distinct height levels** (fingers can't tell gentle gradients apart)
   - **raised ridges where depth jumps**, so object outlines stand out
   - the far background is flattened, so the subject stands alone
5. **Feel it now:** touch or keyboard exploration with sound, vibration and spoken object names, plus **"Describe the whole scene"**, which orders objects nearest first.
6. **Make it real:** a live 3D preview, then a download:
   - a **watertight STL** (2 mm base, Grade 1 Braille label at standard 2.5 mm dot / 6.2 mm cell spacing), or
   - a **swell-paper PNG**, where levels become dot textures and outlines are solid black.

## The AI

| | Model | Role | Runs on |
|---|---|---|---|
| Depth | [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) (ONNX, fp16 / int8) | Relative depth for every pixel: the shape of the relief | WebGPU, falling back to WASM CPU |
| Objects | [DETR ResNet-50](https://huggingface.co/Xenova/detr-resnet-50) (ONNX, int8) | Names and boxes for 80 COCO categories: what's under your finger, the Braille label, the scene description | WASM CPU |

Both run through [Transformers.js](https://github.com/huggingface/transformers.js). The weights download once from the Hugging Face Hub and are then cached by the browser.

The interesting part is **combining** them. The depth model alone can't say *what* you're touching, and the detector alone can't say what's *in front*. Feelable takes the median tactile level inside each detection box to rank objects front to back ("Nearest is the dog, bottom left. Then the person, middle, right."). It uses the smallest box under your finger to decide what you're touching.

## Representative inputs and outputs

Real output from the deployed build on the bundled samples (Chrome on a MacBook, depth on the GPU and objects on the CPU, default settings):

| Photo | DETR found (confidence) | Braille label | "Describe the whole scene" | Time (depth / objects) |
|---|---|---|---|---|
| Dog leaning out of a car window | dog 1.00 (car 0.70 on some runs) | dog | "I found a dog. Nearest is the dog, centre." With the car: "Nearest is the car, right. Behind it, the dog, middle distance, centre." ✔ The window frame really is in front | 1.2 s / 6.1 s |
| Man standing with a bicycle | person 1.00, bicycle 1.00, backpack 0.99 | person and bicycle | "Nearest is the bicycle, bottom. Behind it, the person, middle distance, centre; the backpack…" ✔ | 1.3 s / 6.1 s |
| Café table with coffee | 18 objects: 10 chairs, 2 tables, 2 cups, 2 people, spoon, car | 2 dining tables and 10 chairs ⚠️ | "I found 2 dining tables, 10 chairs, 2 cups and 2 people, and 2 other kinds of thing. Nearest is the dining table…" | 0.6 s / 6.2 s |
| Black cat on a sofa | cat 1.00, couch 0.80 | cat and couch | "Nearest is the couch, centre. Behind it, the cat, close, centre." | 0.6 s / 7.0 s |
| Courbet painting, 1842 (failure case) | person 0.99, **cell phone 0.86** ❌ | person and cell phone ❌ | The figure's shape is raised plausibly, but the black dog is missed and a phone is "found" in an 1842 painting | 0.3 s / 7.6 s |

⚠️ In the café scene the label goes to the biggest things (tables and chairs), not the coffee the photographer meant. The label is editable for exactly this reason.

**What the touch map looks like:** for the dog photo, the far sky is flattened to the floor, the dog's head sits two levels up with a raised ridge around its outline, and the car's window frame is the tallest level.

## Testing

- `npm test` runs unit tests (Node's built-in runner) on everything except the models themselves:
  - **tactile shaping:** outlier-robust normalisation, distinct levels, flattened background, ridges on the near side of an edge
  - **Braille:** letters, capital sign, number sign, spaces, dot geometry
  - **mesh:** every edge of the STL is shared by exactly two triangles (watertight, so slicers accept it); dots reach the right height; binary STL size is correct
  - **descriptions:** smallest-box-wins, plurals ("3 people"), nearest-first ordering, no-detection fallback
- **Real-model runs:** the sample photos were run through both models in a real browser (table above), in development, on the production build served locally, and on the live Vercel site. `video/bench.mjs` repeats this automatically.
- **Accessibility checks:** keyboard-only exploration (arrow keys move, Enter describes), live-region announcements, and focus order. Speech, sound and vibration can each be switched off.

### Bugs found by testing with real photos (and fixed)

| What happened | Cause | Fix |
|---|---|---|
| Outline ridges were completely missing on real photos (0 of 38,400 cells) | Edges were detected *after* smoothing, which spreads a sharp jump over several cells, below the threshold | Edges come from a lightly smoothed copy, comparing cells two apart. Regression test added |
| The page froze for about 6 s while objects were detected | DETR ran on the main thread | Both models moved to a Web Worker: worst main-thread stall went from about 6 s to 0.26 s |
| After switching photos, the old Braille label stayed for about 7 s, and a slow earlier result could overwrite a newer photo | Shared state with no run identity | Each photo gets a run token; stale results are dropped and the label resets immediately |
| Arrow-key steps jumped over thin outlines without reporting them | Steps are about 7 cells; ridges are 3 | Every cell along each step is checked, and it says "crossed an outline" |
| Labels like "backpack and person" and "10 chairs and 2 people" | Labels were ranked by count | Ranked by box area × confidence, with people and animals first |
| A café description listed 18 objects | Every detection was read out | Top 4 kinds, one mention each, plus "and N other kinds of thing" |
| The model download failed on a flaky connection | One failed request ended the session | 5 retries with back-off, a clear message and a Try again button |

## Limitations and failure cases

- **Depth is relative, not measured.** It knows the dog is in front of the seat, not how many metres away it is.
- **Paintings and photos of photos** come out wrong or flat: the model sees brush-painted depth cues differently from real ones. The Courbet sample is included on purpose to show this.
- **Glass, mirrors and screens** confuse depth: a window can read as a wall.
- **Object names cover only 80 COCO categories.** There's nothing for plants, most foods or landmarks, and small or partly hidden objects get missed. The shapes are still raised; they just aren't named.
- **Braille is uncontracted (Grade 1) English only.** The dots need a printer that can resolve about 0.8 mm. The swell-paper export prints Braille as Unicode for a sighted helper; real swell-paper Braille needs an embosser.
- **The first run downloads about 70–95 MB** of weights (27–50 MB depth, 43 MB objects). On a slow connection that takes minutes. It's cached after that.
- **Vibration** only works where the browser supports it (Android Chrome; not iPhone Safari). Sound and speech work everywhere.

## Run it yourself

```bash
git clone https://github.com/shineyrbl-byte/feelable
cd feelable
npm install
npm run dev     # http://localhost:5173
npm test
npm run build   # static site in dist/
```

## Built with

TypeScript, Vite, Transformers.js (ONNX Runtime Web, with WebGPU and WASM), three.js, the Web Audio API, the Vibration API and the Web Speech API.

**Pre-existing components:** the two pretrained models, Transformers.js, three.js (including OrbitControls), and the sample photos (Wikimedia Commons, CC0 or public domain, see [`public/samples/CREDITS.md`](public/samples/CREDITS.md)).

**Built during the event:** the tactile shaping pipeline, the Braille layout, the STL generator, the depth-plus-objects scene description, touch exploration (sound, vibration, speech, keyboard), the swell-paper export, the UI and the tests.

**AI assistance:** developed with Claude Code as a coding assistant.

## Team

Solo project by Avisha Srivastava: idea, design, build and testing.

## License

MIT. Sample photos keep their own CC0 or public-domain status.
