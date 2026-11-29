# Devpost submission: AI OpenBuild 2026

> ✅ Submitted 29 Nov 2026 · solo entry · results pending.

**Project name:** Feelable

**Tagline:** Turn any photo into something you can touch. On-device AI shapes it into a 3D-printable relief with Braille, or lets you feel it now.

**Links**
- Try it: https://feelable.vercel.app
- Code: https://github.com/shineyrbl-byte/feelable
- Video demo link: https://youtu.be/L5pQwsOxcV4

**Image gallery (upload in this order, from ~/Downloads):** feelable-1-cover, 2-two-ai-models, 3-feel-it-now, 4-make-it-real, 5-people-pets-things, 6-honest-failure

**Built with:** typescript, vite, transformers.js, onnx-runtime-web, webgpu, depth-anything-v2, detr, three.js, web-audio-api, vibration-api, web-speech-api, vercel

**Team:** solo (Avisha Srivastava: idea, design, build, testing)

---

## About the project (paste into "Story")

## Inspiration
Photos are everywhere, and for blind and low-vision people they're mostly locked behind one-line captions. "A dog in a car" doesn't say where the dog is, which way it's facing, or that the window frame is in front of it. Teachers make tactile graphics by hand, slowly and expensively. I wanted to see whether a depth model could do that shaping automatically, and whether you could *feel* a photo on a phone before printing anything.

## What it does
**Feelable turns any photo into something you can touch.**
1. Choose a photo (camera, file or a sample). Nothing is uploaded.
2. **Two AI models run in the browser:** Depth Anything V2 estimates how far away every pixel is, and DETR finds and names objects.
3. **Made for fingers:** the depth map is smoothed, cut into a few distinct height levels (fingers can't read gradients), gets raised ridges where depth jumps (object outlines), and the far background is flattened.
4. **Feel it now:** drag a finger across the photo. The pitch rises as things get nearer, outlines click, the phone vibrates, and it says what you're touching ("dog, middle", "car, nearest"). Keyboard users get the same with arrow keys. **"Describe the whole scene"** ranks objects nearest first: *"I found a dog and a car. Nearest is the car, right. Behind it, the dog, middle distance, centre."*
5. **Make it real:** a live 3D preview, then a **watertight STL** with a **Grade 1 Braille label** at standard sign spacing, or a **swell-paper PNG**.

## How we built it (the AI)
- **Depth Anything V2 Small** (ONNX fp16 on WebGPU, int8 fallback on CPU) gives relative depth: the *shape*.
- **DETR ResNet-50** (ONNX int8, CPU) gives 80 COCO object classes with boxes: the *what*.
- **Combining them** is the core idea. The median tactile level inside each detection box ranks objects front to back, and the smallest box under the finger decides what you're touching. Neither model can do this alone.
- Both run through **Transformers.js** in a **Web Worker**, so the page stays responsive. Weights are cached after the first visit.
- Everything else was built during the event: the tactile shaping, Braille layout, STL mesher, sound/vibration/speech exploration, swell-paper export and UI (TypeScript, Vite, three.js, Web Audio, Vibration and Web Speech APIs).

## Representative inputs and outputs
| Photo | Objects found | Braille label | Notes |
|---|---|---|---|
| Dog out of a car window | dog 1.00, car 0.70 | "dog and car" | The car's window frame is correctly the nearest level |
| Man with a bicycle | person 1.00, bicycle 1.00, backpack 0.99 | "person and bicycle" | Clean bike outline in the touch map |
| Cat on a sofa | cat 1.00, couch 0.80 | "cat and couch" | |
| Café table | 18 objects | "2 dining tables and 10 chairs" ⚠️ | The label picks the biggest things, not the coffee. Editable |
| **1842 Courbet painting** | person 0.99, **cell phone 0.86** ❌ | | Misses the black dog and invents a phone. Depth still separates the figure |

Timing on a MacBook in Chrome: depth 0.3–1.3 s (GPU), objects 6–7.6 s (CPU).

## How we tested it
- **13 unit tests:**
  - tactile levels and flattened background
  - ridges on the near side of an edge, including a regression test that outlines survive smoothing
  - Braille cells, capital and number signs
  - every STL edge shared by exactly two triangles (watertight), and dot height
  - nearest-first descriptions, label ranking, and summarising busy scenes
- **Real-model runs** on the samples in development, on the production build, and on the live site (scripted in `video/bench.mjs`).
- **Bugs found by real runs, all fixed:**
  - outline ridges were missing entirely on real photos (detected after smoothing)
  - the page froze for about 6 s during detection (models moved to a Web Worker: worst stall 0.26 s)
  - the old Braille label and readout stayed visible after switching photos (fixed with run tokens)
  - arrow-key steps skipped thin outlines (every cell along a step is checked now)
  - poor labels like "backpack and person" (now ranked by prominence, people and animals first)
  - downloads failed on a flaky connection (5 retries, plus a Try again button)

## Challenges we ran into
- **Depth for eyes isn't depth for fingers.** Gentle gradients are unreadable by touch, so the shaping and its parameters took the most iteration.
- **Combining two models** into words that are actually useful, without reading out 18 café chairs.
- **Running about 95 MB of models smoothly on a phone-class device:** WebGPU with CPU fallback, a Web Worker, and caching.

## Limitations
- **Depth is relative, not metric.**
- **Paintings, glass, mirrors and screens** fool the depth model.
- **DETR knows only 80 categories:** no plants, most foods or landmarks, and small objects get missed.
- **Braille is Grade 1 English only.**
- **The first visit downloads about 70–95 MB** of models; after that they're cached.
- **Vibration needs Android Chrome.** iPhone Safari doesn't support it, though sound and speech work everywhere.

## What's next
- Test with blind users and teachers of the visually impaired, and tune levels and ridge heights against real prints.
- Segmentation masks instead of boxes, so object outlines can be named.
- Contracted (Grade 2) and other languages' Braille.
- A small vision-language model for richer descriptions.

## AI disclosure
The app's AI is two pretrained open models (Depth Anything V2 Small, DETR ResNet-50) run on-device with Transformers.js. Development was assisted by Claude Code. The sample photos are CC0 or public domain from Wikimedia Commons, credited in the repo.
