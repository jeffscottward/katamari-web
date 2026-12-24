import * as THREE from 'three';

const THUMB_PX = 192;

/**
 * A small stage that shows one character, ball or object. It draws with the game's own renderer, so
 * the gallery and the customizer need no second WebGL context (phones allow only a few).
 */
export class Showroom {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly turntable = new THREE.Group();
  private readonly floor: THREE.Mesh;
  private target: THREE.WebGLRenderTarget | null = null;
  private angle = 0;
  private userAngle = 0;
  /** Where the subject stands on screen, as a fraction of the canvas away from its centre. */
  private shift = { x: 0, y: 0 };
  private aspect: number;

  constructor(aspect: number) {
    this.aspect = aspect;
    this.camera = new THREE.PerspectiveCamera(32, aspect, 0.01, 50);
    this.scene.background = new THREE.Color('#432352');
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#7a6a80', 1.5));
    const key = new THREE.DirectionalLight('#fff7ed', 2.4);
    key.position.set(2, 3, 3);
    const rim = new THREE.DirectionalLight('#f58fb0', 1.4);
    rim.position.set(-3, 2, -3);
    this.floor = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.6, 0.08, 40),
      new THREE.MeshStandardMaterial({ color: '#f3e2bf', roughness: 0.7 }),
    );
    this.floor.position.y = -0.04;
    this.scene.add(key, rim, this.floor, this.turntable);
  }

  /** Puts subjects on the stage. The caller owns them and removes them with `clear`. */
  setSubjects(...subjects: THREE.Object3D[]): void {
    this.turntable.clear();
    for (const s of subjects) this.turntable.add(s);
  }

  clear(): void {
    this.turntable.clear();
  }

  setShift(x: number, y: number): void {
    this.shift = { x, y };
  }

  spin(deltaRad: number): void {
    this.userAngle += deltaRad;
  }

  resize(width: number, height: number): void {
    this.aspect = Math.max(width, 1) / Math.max(height, 1);
  }

  render(renderer: THREE.WebGLRenderer, dtSec: number): void {
    this.angle += dtSec * 0.5;
    this.turntable.rotation.y = Math.sin(this.angle) * 0.6 + this.userAngle;
    this.floor.visible = true;
    const size = renderer.getSize(new THREE.Vector2());
    this.camera.aspect = this.aspect;
    this.camera.position.set(0, 1.5, this.aspect < 0.8 ? 10.5 : 6.2);
    this.camera.lookAt(0, 0.85, 0);
    this.camera.setViewOffset(size.x, size.y, -this.shift.x * size.x, -this.shift.y * size.y, size.x, size.y);
    this.camera.updateProjectionMatrix();
    renderer.render(this.scene, this.camera);
  }

  /** Draws one object into a small picture and returns it as a PNG data URL. */
  thumbnail(renderer: THREE.WebGLRenderer, subject: THREE.Object3D): string {
    const kept = [...this.turntable.children];
    const background = this.scene.background;
    this.target ??= new THREE.WebGLRenderTarget(THUMB_PX, THUMB_PX, { samples: 4 });
    this.setSubjects(subject);
    this.turntable.rotation.y = 0;
    this.floor.visible = false;
    this.scene.background = null;

    const box = new THREE.Box3().setFromObject(subject);
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(0.001, box.getBoundingSphere(new THREE.Sphere()).radius);
    const camera = new THREE.PerspectiveCamera(30, 1, radius * 0.1, radius * 20);
    camera.position.copy(center).add(new THREE.Vector3(0.75, 0.6, 1).normalize().multiplyScalar(radius * 4));
    camera.lookAt(center);

    const before = renderer.getRenderTarget();
    const clearAlpha = renderer.getClearAlpha();
    const pixels = new Uint8Array(THUMB_PX * THUMB_PX * 4);
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, camera);
    renderer.readRenderTargetPixels(this.target, 0, 0, THUMB_PX, THUMB_PX, pixels);
    renderer.setRenderTarget(before);
    renderer.setClearAlpha(clearAlpha);
    this.scene.background = background;
    this.setSubjects(...kept);

    const canvas = document.createElement('canvas');
    canvas.width = THUMB_PX;
    canvas.height = THUMB_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const image = ctx.createImageData(THUMB_PX, THUMB_PX);
    // A render target holds linear light, bottom row first. Turn it into a normal sRGB picture.
    for (let y = 0; y < THUMB_PX; y += 1) {
      for (let x = 0; x < THUMB_PX * 4; x += 1) {
        const v = pixels[(THUMB_PX - 1 - y) * THUMB_PX * 4 + x]!;
        image.data[y * THUMB_PX * 4 + x] = x % 4 === 3 ? v : 255 * Math.pow(v / 255, 1 / 2.2);
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  dispose(): void {
    this.turntable.clear();
    this.target?.dispose();
    this.floor.geometry.dispose();
    (this.floor.material as THREE.Material).dispose();
  }
}
