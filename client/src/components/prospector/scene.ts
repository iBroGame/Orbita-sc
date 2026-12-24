// Scene host for the MISC Prospector fan model (see model.ts): renderer, orbit/pinch input, labels, laser-slot highlight.
import {
  ACESFilmicToneMapping,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  RingGeometry,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildProspector } from "./model";

export interface ShipSceneLabels {
  cargo: string; // e.g. "32 SCU"
  laser: string; // short chip, e.g. "Laser"
  laserActive: string; // e.g. "Laser slot · size 1"
}

export interface ShipSceneOptions {
  host: HTMLElement; // positioned container; canvas + label chips are appended here
  labels: ShipSceneLabels;
  reducedMotion: boolean;
  onContextLost?: () => void;
  onHighlight?: (on: boolean) => void;
}

export interface ShipSceneHandle {
  setActive(active: boolean): void;
  setLabels(labels: ShipSceneLabels): void;
  setHighlight(on: boolean): void;
  dispose(): void;
}

const CYAN = 0x6fe3ff;
const AMBER = 0xf0b429;

export function createShipScene(opts: ShipSceneOptions): ShipSceneHandle {
  const { host } = opts;
  let labels = opts.labels;

  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "ship3d-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);

  const scene = new Scene();
  const fog = new Fog(0x0b141d, 16, 30);
  scene.fog = fog;
  const camera = new PerspectiveCamera(36, 1, 0.1, 60);

  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const pmrem = new PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  // ---- lights
  scene.add(new HemisphereLight(0xcfe6ff, 0x0a0e14, 0.6));
  const key = new DirectionalLight(0xffffff, 2.2);
  key.position.set(5, 8, 6);
  scene.add(key);
  const rim = new DirectionalLight(CYAN, 1.2);
  rim.position.set(-6, 3, -6);
  scene.add(rim);

  const mats: Material[] = [];
  const geos: BufferGeometry[] = [];
  const track = <T extends Material>(m: T): T => (mats.push(m), m);
  const root = new Group();
  scene.add(root);

  // ---- the ship
  const model = buildProspector();
  root.add(model.ship);
  geos.push(...model.geos);
  mats.push(...model.mats);
  const { head, headMats, emitterMat, beam, beamMat, plumes, plumeMat } = model;

  // laser slot marker (billboard square bracket)
  const slotGeo = new RingGeometry(0.42, 0.48, 4, 1);
  geos.push(slotGeo);
  const slotMat = track(new MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0, side: DoubleSide, depthTest: false }));
  const slot = new Mesh(slotGeo, slotMat);
  slot.renderOrder = 10;
  slot.visible = false;
  scene.add(slot);
  const slotPos = new Vector3();

  // ---- schematic floor: polar grid + ring
  const floorMat = track(new LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.16 }));
  const floorPts: number[] = [];
  const R = 7;
  for (const r of [2, 4, 6]) {
    for (let i = 0; i < 48; i++) {
      const a0 = (i / 48) * Math.PI * 2, a1 = ((i + 1) / 48) * Math.PI * 2;
      floorPts.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r);
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    floorPts.push(0, 0, 0, Math.cos(a) * R * 0.86, 0, Math.sin(a) * R * 0.86);
  }
  const floorGeo = new BufferGeometry();
  floorGeo.setAttribute("position", new Float32BufferAttribute(floorPts, 3));
  geos.push(floorGeo);
  const floor = new LineSegments(floorGeo, floorMat);
  floor.position.set(0, -0.95, 0.1);
  root.add(floor);

  // ---- label chips (DOM)
  const chip = (cls: string) => {
    const el = document.createElement("div");
    el.className = "ship3d-chip " + cls;
    host.appendChild(el);
    return el;
  };
  const cargoChip = chip("cargo");
  const laserChip = chip("laser");
  const cargoAnchor = model.cargoAnchor;
  const headAnchor = model.headAnchor;
  const cargoNormal = new Vector3(1, 0.6, 0);
  const cargoNormalL = new Vector3(-1, 0.6, 0);
  const headNormal = new Vector3(0, 0.2, 1);

  // ---- state
  let yaw = -0.7, pitch = 0.42, dist = 9.4;
  const DIST_MIN = 6, DIST_MAX = 16, PITCH_MIN = 0.04, PITCH_MAX = 1.25;
  const target = new Vector3(0, -0.1, 0.15);
  let highlighted = false;
  let hlLevel = 0; // 0..1 eased
  let active = false;
  let raf = 0;
  let lastT = 0;
  let idleFor = 99;
  let disposed = false;
  let manual = false;
  let freeView = false; // external control (test hook)
  let width = 0, height = 0;
  const raycaster = new Raycaster();

  function applyCamera() {
    pitch = Math.max(manual && freeView ? -1.55 : PITCH_MIN, Math.min(manual && freeView ? 1.55 : PITCH_MAX, pitch));
    dist = Math.max(DIST_MIN, Math.min(manual && freeView ? 60 : DIST_MAX, dist));
    camera.position.set(
      target.x + dist * Math.sin(yaw) * Math.cos(pitch),
      target.y + dist * Math.sin(pitch),
      target.z + dist * Math.cos(yaw) * Math.cos(pitch),
    );
    camera.lookAt(target);
  }

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the model fully visible on narrow viewports
    camera.fov = w / h < 1.5 ? 44 : 36;
    camera.updateProjectionMatrix();
  }

  const tmp = new Vector3();
  const toCam = new Vector3();
  // returns the placed rect so two chips can be nudged apart
  function placeChip(el: HTMLElement, anchor: Object3D, normal: Vector3, dy = 0) {
    anchor.getWorldPosition(tmp);
    toCam.copy(camera.position).sub(tmp);
    const facing = toCam.dot(normal) > 0;
    tmp.project(camera);
    const behind = tmp.z > 1;
    const w = el.offsetWidth, h = el.offsetHeight;
    let x = (tmp.x * 0.5 + 0.5) * width;
    let y = (-tmp.y * 0.5 + 0.5) * height + dy;
    x = Math.max(w / 2 + 6, Math.min(width - w / 2 - 6, x));
    y = Math.max(h * 1.3 + 4, Math.min(height - 8, y));
    el.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px) translate(-50%,-130%)";
    el.style.opacity = behind ? "0" : facing ? "1" : "0.2";
    return { x, y, w, h };
  }
  function placeChips() {
    // expose the laser head's screen position (for previews/tests and potential UI hints)
    model.slotAnchor.getWorldPosition(tmp);
    tmp.project(camera);
    host.dataset.head = Math.round((tmp.x * 0.5 + 0.5) * width) + "," + Math.round((-tmp.y * 0.5 + 0.5) * height);
    // pick the pod pair on the side facing the camera
    model.cargoAnchor.getWorldPosition(tmp);
    const dR = camera.position.distanceToSquared(tmp);
    model.cargoAnchorL.getWorldPosition(tmp);
    const left = camera.position.distanceToSquared(tmp) < dR;
    const c = placeChip(cargoChip, left ? model.cargoAnchorL : cargoAnchor, left ? cargoNormalL : cargoNormal);
    const l = placeChip(laserChip, headAnchor, headNormal);
    if (Math.abs(c.x - l.x) < (c.w + l.w) / 2 + 4 && Math.abs(c.y - l.y) < c.h + 6) {
      placeChip(laserChip, headAnchor, headNormal, c.y > l.y ? -(c.h + 10) : c.h + 10);
    }
  }

  function setChipText() {
    cargoChip.textContent = labels.cargo;
    cargoChip.style.display = labels.cargo ? "" : "none";
    laserChip.textContent = highlighted ? labels.laserActive : labels.laser;
    laserChip.classList.toggle("on", highlighted);
  }

  const amberC = new Color(AMBER), emitIdle = new Color(0xbfe2ff), emitHot = new Color(0xffd36b);
  function frame(t: number) {
    raf = 0;
    if (disposed || !active) return;
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    if (!manual) {
      idleFor += dt;
      if (!opts.reducedMotion && idleFor > 2.2 && pointers.size === 0) yaw += dt * 0.32;
    }
    applyCamera();
    // glow animation
    const s = t / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(s * 2.6);
    plumeMat.opacity = 0.22 + 0.08 * Math.sin(s * 9) + 0.05 * pulse;
    for (const p of plumes) p.scale.y = 1 + 0.06 * Math.sin(s * 11 + p.position.x);
    // highlight easing
    hlLevel += ((highlighted ? 1 : 0) - hlLevel) * Math.min(1, dt * 8);
    const hl = hlLevel;
    for (const m of headMats) {
      m.emissive.copy(amberC);
      m.emissiveIntensity = hl * (0.35 + 0.25 * pulse);
    }
    emitterMat.color.copy(emitIdle).lerp(emitHot, hl);
    slot.visible = hl > 0.02;
    slotMat.opacity = hl * (0.55 + 0.4 * pulse);
    model.slotAnchor.getWorldPosition(slotPos);
    slot.position.copy(slotPos);
    const sc = 1 + 0.12 * pulse;
    slot.scale.set(sc, sc, 1);
    slot.quaternion.copy(camera.quaternion);
    slot.rotateZ(Math.PI / 4);
    beam.visible = hl > 0.02;
    beamMat.opacity = hl * (0.3 + 0.15 * pulse);
    renderer.render(scene, camera);
    placeChips();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (disposed || raf || !active) return;
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }

  // ---- input
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  let down: { x: number; y: number; t: number; id: number } | null = null;
  let moved = 0;

  function onDown(e: PointerEvent) {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    idleFor = 0;
    if (pointers.size === 1) {
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
      moved = 0;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      down = null;
    }
  }
  function onMove(e: PointerEvent) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    idleFor = 0;
    if (pointers.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      yaw -= dx * 0.0085;
      pitch += dy * 0.0065;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && d > 0) dist *= pinchDist / d;
      pinchDist = d;
    }
    if (!raf) renderOnce();
  }
  function onUp(e: PointerEvent) {
    const had = pointers.delete(e.pointerId);
    idleFor = 0;
    if (!had) return;
    // event timestamps, so a busy main thread doesn't turn a quick tap into a 'long press'
    if (down && down.id === e.pointerId && moved < 8 && e.timeStamp - down.t < 600) tap(e.clientX, e.clientY);
    down = null;
    pinchDist = 0;
  }
  function onCancel(e: PointerEvent) {
    pointers.delete(e.pointerId);
    down = null;
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    dist *= Math.exp(e.deltaY * 0.0012);
    idleFor = 0;
    if (!raf) renderOnce();
  }
  const ndc = new Vector2();
  function tap(cx: number, cy: number) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(head, true);
    if (hits.length) {
      setHighlight(!highlighted);
      opts.onHighlight?.(highlighted);
    } else if (highlighted) {
      setHighlight(false);
      opts.onHighlight?.(false);
    }
  }
  function renderOnce() {
    if (disposed) return;
    applyCamera();
    renderer.render(scene, camera);
    placeChips();
  }
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("lostpointercapture", onCancel);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  const onLost = (e: Event) => {
    e.preventDefault();
    opts.onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  // deterministic view control for previews/tests: host.dispatchEvent(new CustomEvent("p3d:view", {detail:{yaw,pitch,dist,highlight}}))
  const onView = (e: Event) => {
    const d = (e as CustomEvent<{ yaw?: number; pitch?: number; dist?: number; highlight?: boolean }>).detail ?? {};
    manual = true;
    freeView = !!(d as { free?: boolean }).free;
    const fov = (d as { fov?: number }).fov;
    if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    scene.fog = freeView ? null : fog;
    if (d.yaw !== undefined) yaw = d.yaw;
    if (d.pitch !== undefined) pitch = d.pitch;
    if (d.dist !== undefined) dist = d.dist;
    if (d.highlight !== undefined) { highlighted = d.highlight; hlLevel = d.highlight ? 1 : 0; setChipText(); }
  };
  host.addEventListener("p3d:view", onView);

  const ro = new ResizeObserver(() => {
    resize();
    if (!raf) renderOnce();
  });
  ro.observe(host);
  resize();
  setChipText();
  applyCamera();
  renderOnce();

  function setHighlight(on: boolean) {
    highlighted = on;
    setChipText();
  }

  return {
    setActive(a) {
      active = a && !disposed;
      if (active) start();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    setLabels(l) {
      labels = l;
      setChipText();
      if (!raf) renderOnce();
    },
    setHighlight,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("p3d:view", onView);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("lostpointercapture", onCancel);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onLost);
      for (const g of new Set(geos)) g.dispose();
      for (const m of mats) m.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      cargoChip.remove();
      laserChip.remove();
    },
  };
}
