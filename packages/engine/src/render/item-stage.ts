import * as THREE from 'three';

/** Where on the page an item is shown, in CSS pixels from the top left corner of the canvas. */
export interface ItemRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ItemView {
  objectId: string;
  rect: ItemRect;
  /** Fills the whole canvas behind the item instead of drawing over the game. */
  alone?: boolean;
  /** Shows only the shape, for items the player has not found yet. */
  silhouette?: boolean;
}

const TURN_RAD_PER_SEC = 1.1;
const POP_SEC = 0.18;

/**
 * Shows one item, slowly turning, in a rectangle of the game's own canvas. It shares the geometry that the
 * level already has on the GPU, so a pickup card costs one more draw call and no second WebGL context.
 */
export class ItemStage {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 10);
  private readonly turntable = new THREE.Group();
  private readonly glow: THREE.Mesh;
  private readonly backdrop = new THREE.Color('#101a30');
  private readonly shadowMaterial = new THREE.MeshBasicMaterial({ color: '#33456b' });
  /** Models by object ID: geometry of the shared template, own materials (three.js caches light setups per material). */
  private readonly models = new Map<string, THREE.Object3D>();
  private view: ItemView | null = null;
  private shownSec = 0;

  constructor() {
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a94a8', 1.9));
    const key = new THREE.DirectionalLight('#fff7ed', 2.2);
    key.position.set(2, 3, 3);
    // From the player's side, so metal is not dark: there is no room to reflect.
    const front = new THREE.DirectionalLight('#ffffff', 0.9);
    front.position.set(-1.2, 1.6, 4);
    this.scene.add(key, front, this.turntable);
    // A soft light disc behind the item: readable over any level without a panel.
    const disc = new THREE.CircleGeometry(1.25, 40);
    const colors = new Float32Array(disc.getAttribute('position').count * 4).fill(1);
    for (let i = 0; i < colors.length; i += 4) colors[i + 3] = i === 0 ? 0.8 : 0;
    disc.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.glow = new THREE.Mesh(
      disc,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.scene.add(this.glow);
    this.camera.position.set(0, 1.5, 4.1);
    this.camera.lookAt(0, 0, 0);
    this.glow.position.copy(this.camera.position).multiplyScalar(-0.27);
    this.glow.quaternion.copy(this.camera.quaternion);
  }

  add(objectId: string, template: THREE.Object3D): void {
    this.modelOf(objectId, template);
  }

  getModel(objectId: string): THREE.Object3D | undefined {
    return this.models.get(objectId);
  }

  /**
   * Draws all added models once into one pixel, so the first pickup does not wait for a shader. `compile` is not
   * enough: browsers finish a shader at its first draw.
   */
  warmUp(renderer: THREE.WebGLRenderer): void {
    this.turntable.add(...this.models.values());
    this.scene.overrideMaterial = null;
    this.glow.visible = true;
    this.draw(renderer, { x: 0, y: 0, width: 1, height: 1 });
    this.showCurrent();
  }

  /** Shows an item, or nothing. The same item again keeps turning where it was. */
  show(view: ItemView | null, template?: THREE.Object3D): void {
    if (view?.objectId !== this.view?.objectId) this.shownSec = 0;
    if (view && template) this.modelOf(view.objectId, template);
    this.view = view;
    this.showCurrent();
  }

  /** A model has loaded. It appears if its item is still the one to show. */
  ready(objectId: string, template: THREE.Object3D): void {
    if (this.view?.objectId !== objectId) return;
    this.modelOf(objectId, template);
    this.showCurrent();
  }

  spin(deltaRad: number): void {
    this.turntable.rotation.y += deltaRad;
  }

  /** True when the item has the canvas for itself and the level must not be drawn. */
  get alone(): boolean {
    return this.view?.alone ?? false;
  }

  get objectId(): string | null {
    return this.turntable.children.length > 0 ? (this.view?.objectId ?? null) : null;
  }

  private showCurrent(): void {
    this.turntable.clear();
    const model = this.view && this.models.get(this.view.objectId);
    if (model) this.turntable.add(model);
  }

  private modelOf(id: string, template: THREE.Object3D): THREE.Object3D {
    const known = this.models.get(id);
    if (known) return known;
    const copy = template.clone(true);
    copy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
    });
    const sphere = new THREE.Box3().setFromObject(copy).getBoundingSphere(new THREE.Sphere());
    copy.position.sub(sphere.center);
    const model = new THREE.Group().add(copy);
    model.scale.setScalar(0.92 / Math.max(sphere.radius, 0.001));
    this.models.set(id, model);
    return model;
  }

  render(renderer: THREE.WebGLRenderer, dtSec: number): void {
    const { view } = this;
    if (!view) return;
    if (view.alone) {
      const before = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(this.backdrop, 1);
      renderer.clear();
      renderer.setClearColor(before, alpha);
    }
    const { width, height } = view.rect;
    if (this.turntable.children.length === 0 || width < 1 || height < 1) return;
    this.shownSec += dtSec;
    this.turntable.rotation.y += dtSec * TURN_RAD_PER_SEC;
    const t = Math.min(1, this.shownSec / POP_SEC);
    this.turntable.scale.setScalar(0.6 + 0.4 * (1 - (1 - t) * (1 - t)));
    this.scene.overrideMaterial = view.silhouette ? this.shadowMaterial : null;
    this.glow.visible = !view.alone;
    this.draw(renderer, view.rect);
  }

  /** Draws the stage over what is on the canvas. Only the depth inside the rectangle is cleared. */
  private draw(renderer: THREE.WebGLRenderer, { x, y, width, height }: ItemRect): void {
    // The item fits the shorter side.
    this.camera.aspect = width / height;
    this.camera.zoom = Math.min(1, this.camera.aspect);
    this.camera.updateProjectionMatrix();

    const size = renderer.getSize(new THREE.Vector2());
    const { autoClear } = renderer;
    renderer.autoClear = false;
    const bottom = size.y - y - height;
    renderer.setViewport(x, bottom, width, height);
    renderer.setScissor(x, bottom, width, height);
    renderer.setScissorTest(true);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
    renderer.autoClear = autoClear;
  }

  /** Drops models whose pack was changed or removed. */
  evict(ids: Iterable<string>): void {
    for (const id of ids) {
      const model = this.models.get(id);
      if (!model) continue;
      this.models.delete(id);
      disposeMaterials(model);
    }
    this.showCurrent();
  }

  dispose(): void {
    this.view = null;
    this.evict([...this.models.keys()]);
    this.glow.geometry.dispose();
    (this.glow.material as THREE.Material).dispose();
    this.shadowMaterial.dispose();
  }
}

/** The geometry belongs to the template. */
function disposeMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of [material ?? []].flat()) m.dispose();
  });
}
