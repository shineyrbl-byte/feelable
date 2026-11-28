// Interactive 3D preview of the printable plate.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class Preview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 2000);
  private controls: OrbitControls;
  private mesh: THREE.Mesh | null = null;
  private frame = 0;

  constructor(private el: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight(0xfff4e6, 0x3a2a20, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-80, 120, 160); // low raking light, like light across a relief
    this.scene.add(key);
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
  }

  show(tris: Float32Array, widthMm: number, depthMm: number) {
    const fresh = !this.mesh;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tris, 3));
    g.computeVertexNormals();
    g.translate(-widthMm / 2, -depthMm / 2, 0);
    g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xe9dcc9, roughness: 0.85, metalness: 0 }));
    this.scene.add(this.mesh);
    if (fresh) {
      const d = Math.max(widthMm, depthMm);
      this.camera.position.set(0, d * 0.95, d * 0.75);
      this.controls.target.set(0, 0, 0);
    }
  }

  snapshot(): string { return this.renderer.domElement.toDataURL('image/png'); }
  dispose() { cancelAnimationFrame(this.frame); this.renderer.dispose(); }
}
