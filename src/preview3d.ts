// Interactive 3D preview of the printable plate.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class Preview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 2000);
  private controls: OrbitControls;
  private mesh: THREE.Mesh | null = null;
  private size = { w: 120, d: 90 };
  private frame = 0;

  constructor(private el: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight(0xfff4e6, 0x3a2a20, 0.55));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
    key.position.set(-220, 90, 60); // low raking light from the left, so every step casts a visible edge
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xbcd2ff, 0.5);
    fill.position.set(160, 120, 140);
    this.scene.add(fill);
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const loop = () => { this.frame = requestAnimationFrame(loop); this.controls.update(); this.renderer.render(this.scene, this.camera); };
    loop();
  }

  private resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.mesh) this.frameView();
  }

  /** Place the camera so the whole plate fits, whatever the box's aspect ratio. */
  private frameView() {
    const vFov = (this.camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const fit = Math.max((this.size.w / 2) / Math.tan(hFov / 2), (this.size.d / 2) / Math.tan(vFov / 2)) * 1.25;
    const dir = new THREE.Vector3(-0.12, 0.62, 0.78).normalize(); // above and in front, slightly from the left
    this.camera.position.copy(dir.multiplyScalar(fit));
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  show(tris: Float32Array, widthMm: number, depthMm: number) {
    const fresh = !this.mesh;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tris, 3));
    g.computeVertexNormals();
    // tint by height (darker clay low, pale clay high) so sighted helpers can see the levels too
    let zMax = 0;
    for (let i = 2; i < tris.length; i += 3) zMax = Math.max(zMax, tris[i]!);
    const colors = new Float32Array(tris.length);
    const lo = new THREE.Color(0x8a6a50), hi = new THREE.Color(0xf6ead8), c = new THREE.Color();
    for (let i = 0; i < tris.length; i += 3) {
      c.copy(lo).lerp(hi, Math.min(1, tris[i + 2]! / (zMax || 1)));
      colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.translate(-widthMm / 2, -depthMm / 2, 0);
    g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }));
    this.scene.add(this.mesh);
    const changed = this.size.w !== widthMm || this.size.d !== depthMm;
    this.size = { w: widthMm, d: depthMm };
    if (fresh || changed) this.frameView();
  }

  snapshot(): string { return this.renderer.domElement.toDataURL('image/png'); }
  dispose() { cancelAnimationFrame(this.frame); this.renderer.dispose(); }
}
