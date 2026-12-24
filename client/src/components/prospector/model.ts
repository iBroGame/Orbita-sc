// Hand-built fan model of the MISC Prospector, modelled from public reference screenshots
// (front / side / top / rear views). Own geometry only: no game files, no extracted meshes.
// Units: ship length ~10 (nose z=+5, tail z=-5), y up, x to starboard. The returned group is scaled down.
import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  AdditiveBlending,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface ProspectorModel {
  ship: Group;
  head: Group; // tappable mining arm + laser head
  headMats: MeshStandardMaterial[]; // tinted on highlight
  emitterMat: MeshBasicMaterial;
  beam: Mesh;
  beamMat: MeshBasicMaterial;
  slotAnchor: Object3D;
  headAnchor: Object3D;
  cargoAnchor: Object3D;
  cargoAnchorL: Object3D;
  plumes: Mesh[];
  plumeMat: MeshBasicMaterial;
  geos: BufferGeometry[];
  mats: Material[];
  triangles: number;
}

type Key = "silver" | "silver2" | "blue" | "dark" | "black" | "glass";

interface Station {
  z: number;
  hw: number; // half width
  top: number;
  bot: number;
  nt?: number; // superellipse exponent, top half
  nb?: number; // bottom half
}

const sgnPow = (v: number, p: number) => Math.sign(v) * Math.pow(Math.abs(v), p);

/** Loft superellipse cross-sections, smooth shaded; triangles are bucketed by a painter into material groups. */
function loft(stations: Station[], segs: number, paint: (c: Vector3, n: Vector3) => Key, keys: Key[]): BufferGeometry {
  const ringPts: Vector3[][] = stations.map((s) => {
    const cy = (s.top + s.bot) / 2, hh = (s.top - s.bot) / 2;
    const pts: Vector3[] = [];
    for (let k = 0; k < segs; k++) {
      const t = -Math.PI / 2 + (k / segs) * Math.PI * 2;
      const c = Math.cos(t), si = Math.sin(t);
      const n = si >= 0 ? s.nt ?? 2.6 : s.nb ?? 2.6;
      pts.push(new Vector3(s.hw * sgnPow(c, 2 / n), cy + hh * sgnPow(si, 2 / n), s.z));
    }
    return pts;
  });
  // vertices: ring vertices + 2 cap centers
  const pos: number[] = [];
  for (const ring of ringPts) for (const p of ring) pos.push(p.x, p.y, p.z);
  const first = stations[0], last = stations[stations.length - 1];
  const c0 = pos.length / 3; pos.push(0, (first.top + first.bot) / 2, first.z);
  const c1 = pos.length / 3; pos.push(0, (last.top + last.bot) / 2, last.z);
  const idx: number[] = [];
  const R = stations.length;
  for (let i = 0; i < R - 1; i++) {
    for (let k = 0; k < segs; k++) {
      const k2 = (k + 1) % segs;
      const a = i * segs + k, b = i * segs + k2, c = (i + 1) * segs + k2, d = (i + 1) * segs + k;
      idx.push(a, b, d, b, c, d);
    }
  }
  for (let k = 0; k < segs; k++) {
    const k2 = (k + 1) % segs;
    idx.push(c0, k2, k);
    idx.push(c1, (R - 1) * segs + k, (R - 1) * segs + k2);
  }
  // orient outward: stations run nose->tail (z decreasing); check one face normal vs radial direction
  const P = (i: number) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  {
    const a = P(idx[0]), b = P(idx[1]), d = P(idx[2]);
    const nrm = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(d, a));
    const mid = a.clone().add(b).add(d).multiplyScalar(1 / 3);
    const cy = (first.top + first.bot) / 2;
    const radial = new Vector3(mid.x, mid.y - cy, 0);
    if (nrm.dot(radial) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // bucket triangles by material key
  const nrmA = g.getAttribute("normal");
  const buckets = new Map<Key, number[]>();
  for (const key of keys) buckets.set(key, []);
  const cen = new Vector3(), nn = new Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    cen.set(0, 0, 0); nn.set(0, 0, 0);
    for (let j = 0; j < 3; j++) {
      const v = idx[i + j];
      cen.x += pos[v * 3] / 3; cen.y += pos[v * 3 + 1] / 3; cen.z += pos[v * 3 + 2] / 3;
      nn.x += nrmA.getX(v); nn.y += nrmA.getY(v); nn.z += nrmA.getZ(v);
    }
    nn.normalize();
    const key = paint(cen, nn);
    (buckets.get(key) ?? buckets.get(keys[0])!).push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const out: number[] = [];
  let start = 0;
  keys.forEach((key, mi) => {
    const list = buckets.get(key)!;
    out.push(...list);
    if (list.length) g.addGroup(start, list.length, mi);
    start += list.length;
  });
  g.setIndex(out);
  return g;
}


/** A surface patch on a loft: angular range [t0,t1] (t=-PI/2 bottom, 0 starboard, PI/2 top), z range, pushed out by off. */
function loftPatch(all: Station[], z0: number, z1: number, t0: number, t1: number, steps: number, off: number): BufferGeometry {
  const st = all.filter((s) => s.z <= Math.max(z0, z1) + 1e-6 && s.z >= Math.min(z0, z1) - 1e-6);
  const pos: number[] = [];
  for (const s of st) {
    const cy = (s.top + s.bot) / 2, hh = (s.top - s.bot) / 2;
    for (let k = 0; k <= steps; k++) {
      const t = t0 + ((t1 - t0) * k) / steps;
      const c = Math.cos(t), si = Math.sin(t);
      const n = si >= 0 ? s.nt ?? 2.6 : s.nb ?? 2.6;
      pos.push((s.hw + off) * sgnPow(c, 2 / n), cy + (hh + off) * sgnPow(si, 2 / n), s.z);
    }
  }
  const idx: number[] = [];
  const W = steps + 1;
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < steps; k++) {
    const a = i * W + k, b = a + 1, c = a + W + 1, d = a + W;
    idx.push(a, b, d, b, c, d);
  }
  if (idx.length) {
    const v = (i: number) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const A = v(idx[0]), B = v(idx[1]), D = v(idx[2]);
    const nrm = new Vector3().subVectors(B, A).cross(new Vector3().subVectors(D, A));
    const s0 = st[0];
    if (nrm.dot(new Vector3(A.x, A.y - (s0.top + s0.bot) / 2, 0)) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Sample a smooth profile: control rows [z, hw, top, bot] -> dense stations via Catmull-Rom per channel. */
function profile(rows: number[][], steps: number, nt = 2.6, nb = 2.6): Station[] {
  const out: Station[] = [];
  const n = rows.length;
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  for (let i = 0; i < n - 1; i++) {
    const r0 = rows[Math.max(0, i - 1)], r1 = rows[i], r2 = rows[i + 1], r3 = rows[Math.min(n - 1, i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const v = [0, 1, 2, 3].map((c) => cr(r0[c], r1[c], r2[c], r3[c], t));
      out.push({ z: v[0], hw: Math.max(0.01, v[1]), top: v[2], bot: v[3], nt: r1[4] ?? nt, nb: r1[5] ?? nb });
    }
  }
  const l = rows[n - 1];
  out.push({ z: l[0], hw: Math.max(0.01, l[1]), top: l[2], bot: l[3], nt: l[4] ?? nt, nb: l[5] ?? nb });
  return out;
}

export function buildProspector(): ProspectorModel {
  const geos: BufferGeometry[] = [];
  const mats: Material[] = [];
  const M = <T extends Material>(m: T) => (mats.push(m), m);
  const G = <T extends BufferGeometry>(g: T) => (geos.push(g), g);

  const silver = M(new MeshStandardMaterial({ color: 0x7c838a, metalness: 0.9, roughness: 0.32, envMapIntensity: 0.95, side: DoubleSide }));
  const silver2 = M(new MeshStandardMaterial({ color: 0x5b6269, metalness: 0.9, roughness: 0.4, envMapIntensity: 0.9, side: DoubleSide }));
  const blue = M(new MeshStandardMaterial({ color: 0x203150, metalness: 0.6, roughness: 0.42, side: DoubleSide }));
  const dark = M(new MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.6, roughness: 0.5, side: DoubleSide }));
  const black = M(new MeshStandardMaterial({ color: 0x111316, metalness: 0.4, roughness: 0.6, side: DoubleSide }));
  const glass = M(new MeshStandardMaterial({ color: 0x1a2a36, metalness: 0.2, roughness: 0.04, transparent: true, opacity: 0.5, depthWrite: false }));
  const KEYS: Key[] = ["silver", "silver2", "blue", "dark", "black", "glass"];
  const MATS = [silver, silver2, blue, dark, black, glass];

  const ship = new Group();
  const body = new Group();
  ship.add(body);
  const add = (geo: BufferGeometry, mat: Material | Material[], parent: Object3D = body) => {
    G(geo);
    const m = new Mesh(geo, mat);
    parent.add(m);
    return m;
  };

  // ---------- front hull / cockpit section
  const frontRows = [
    [5.05, 0.05, -0.05, -0.42, 2.2, 2.2],
    [5.0, 0.55, 0.25, -0.55, 2.4, 2.4],
    [4.85, 0.82, 0.55, -0.7, 2.5, 2.6],
    [4.45, 0.97, 0.76, -0.82, 2.6, 2.8],
    [3.8, 1.02, 0.92, -0.86, 2.7, 3.0],
    [2.4, 1.05, 1.08, -0.86, 2.7, 3.2],
    [1.5, 1.02, 1.08, -0.82, 2.7, 3.2],
    [1.15, 0.88, 1.0, -0.74, 2.7, 3.2],
  ];
  const frontAll = profile(frontRows, 7);
  // main shell behind the glazing
  add(loft(frontAll.filter((st) => st.z <= 4.0), 32, () => "silver", KEYS), MATS);
  // glass bubble (slightly inset), visible between hood and lip
  const bubble = frontAll.filter((st) => st.z >= 3.95).map((st) => ({ ...st, hw: st.hw * 0.965, top: st.top * 0.96, bot: st.bot * 0.96 }));
  add(loft(bubble, 32, () => "glass", KEYS), MATS);
  // hood: top shell overhanging the glass
  const PI = Math.PI;
  add(loftPatch(frontAll, 4.0, 4.9, 0.72, PI - 0.72, 20, 0.0), silver);
  add(loftPatch(frontAll, 4.62, 4.9, 0.72, PI - 0.72, 20, 0.012), black); // dark hood brow over the windscreen
  add(loftPatch(frontAll, 4.0, 4.9, 0.72, 0.82, 2, 0.012), black); // hood rim (sides)
  add(loftPatch(frontAll, 4.0, 4.9, PI - 0.82, PI - 0.72, 2, 0.012), black);
  // lower lip with lamps
  add(loftPatch(frontAll, 4.0, 5.05, -PI / 2 - 1.25, -PI / 2 + 1.25, 20, 0.0), black);
  // dark roof strip
  add(loftPatch(frontAll, 2.6, 4.6, PI / 2 - 0.28, PI / 2 + 0.28, 8, 0.01), dark);
  // navy side panels (both sides) + door frame
  add(loftPatch(frontAll, 1.6, 3.85, -0.32, 0.26, 10, 0.01), blue);
  add(loftPatch(frontAll, 1.6, 3.85, PI - 0.26, PI + 0.32, 10, 0.01), blue);
  add(loftPatch(frontAll, 3.2, 3.75, 0.32, 0.8, 6, 0.016), silver2); // side doors
  add(loftPatch(frontAll, 3.2, 3.75, PI - 0.8, PI - 0.32, 6, 0.016), silver2);
  for (const zc of [3.0, 1.9]) add(loftPatch(frontAll, zc - 0.03, zc + 0.03, -PI / 2, 1.5 * PI, 48, 0.014), silver2); // panel seams
  // belly chin strip
  add(loftPatch(frontAll, 1.3, 4.0, -PI / 2 - 0.45, -PI / 2 + 0.45, 8, 0.01), silver2);
  // lower lip bar with 3 + 3 round lamps
  const lip = add(new BoxGeometry(1.5, 0.22, 0.36), black);
  lip.position.set(0, -0.46, 4.96);
  const lampMat = M(new MeshBasicMaterial({ color: 0xfff1c8 }));
  const lampGeo = G(new CylinderGeometry(0.07, 0.07, 0.05, 14));
  const lampRim = G(new TorusGeometry(0.085, 0.02, 6, 16));
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = sx * (0.2 + i * 0.2), z = 5.145;
      const l = new Mesh(lampGeo, lampMat); l.rotation.x = Math.PI / 2; l.position.set(x, -0.46, z); body.add(l);
      const r = new Mesh(lampRim, silver); r.position.set(x, -0.46, z + 0.005); body.add(r);
    }
  }
  // cockpit interior: light walls, seat and console seen through the glass
  const wallMat = M(new MeshStandardMaterial({ color: 0xc9c6bd, roughness: 0.7, metalness: 0.1, emissive: 0x3a3630, emissiveIntensity: 0.6 }));
  const back = add(new BoxGeometry(1.6, 1.25, 0.06), wallMat); back.position.set(0, 0.05, 3.98);
  const seat = add(new BoxGeometry(0.45, 0.6, 0.35), M(new MeshStandardMaterial({ color: 0x3a2a24, roughness: 0.8 }))); seat.position.set(0, -0.2, 4.3);
  const consoleM = add(new BoxGeometry(0.9, 0.18, 0.3), dark); consoleM.position.set(0, -0.28, 4.72);
  const floorC = add(new BoxGeometry(1.5, 0.05, 1.0), dark); floorC.position.set(0, -0.5, 4.45);
  // side round ducts + elbow thrusters
  const ductRing = G(new TorusGeometry(0.42, 0.11, 10, 24));
  const ductDisc = G(new CircleGeometry(0.36, 20));
  for (const sx of [-1, 1]) {
    const ring = new Mesh(ductRing, silver);
    ring.rotation.y = Math.PI / 2; ring.position.set(sx * 1.02, -0.02, 2.55); body.add(ring);
    const disc = new Mesh(ductDisc, black);
    disc.rotation.y = sx * Math.PI / 2; disc.position.set(sx * 1.0, -0.02, 2.55); body.add(disc);
    const curve = new CatmullRomCurve3([
      new Vector3(sx * 1.0, -0.02, 2.55), new Vector3(sx * 1.38, -0.02, 2.5), new Vector3(sx * 1.6, 0.0, 2.2), new Vector3(sx * 1.62, 0.02, 1.85),
    ]);
    add(new TubeGeometry(curve, 16, 0.27, 12, false), silver);
    const cap = add(new CircleGeometry(0.27, 12), black);
    cap.position.set(sx * 1.62, 0.02, 1.84); cap.rotation.y = Math.PI;
    // small fin under the elbow
    const fin = add(new BoxGeometry(0.06, 0.32, 0.6), silver2);
    fin.position.set(sx * 1.62, -0.3, 2.05); fin.rotation.x = -0.35;
  }

  // ---------- mid core between the pods (z 1.3 .. -1.1) with roof truss and pipes
  const core = profile([[1.3, 0.72, 0.78, -0.72, 3.5, 3.5], [-1.1, 0.72, 0.78, -0.66, 3.5, 3.5]], 1);
  add(loft(core, 24, () => "dark", KEYS), MATS);
  for (const sx of [-1, 1]) {
    const pipe = new CatmullRomCurve3([new Vector3(sx * 0.42, 0.98, 1.4), new Vector3(sx * 0.34, 0.95, 0.3), new Vector3(sx * 0.2, 0.92, -0.6), new Vector3(sx * 0.16, 0.95, -1.15)]);
    add(new TubeGeometry(pipe, 14, 0.1, 10, false), silver);
  }
  const strutGeo = G(new BoxGeometry(0.07, 0.07, 0.66));
  for (let i = 0; i < 5; i++) {
    const z = 1.15 - i * 0.48;
    const st = new Mesh(strutGeo, silver2);
    st.position.set(0, 0.92, z - 0.12); st.rotation.y = (i % 2 ? 1 : -1) * 0.75; body.add(st);
  }
  const roofPlate = add(new BoxGeometry(0.86, 0.06, 2.3), black);
  roofPlate.position.set(0, 0.8, 0.1);

  // ---------- 4 ore pods: vertical octagonal prisms, two per side
  const podGeo = G(new CylinderGeometry(0.62, 0.62, 1.32, 8));
  const bandGeo = G(new CylinderGeometry(0.645, 0.645, 0.1, 8));
  const capGeo = G(new CylinderGeometry(0.5, 0.6, 0.09, 8));
  const hatchGeo = G(new CylinderGeometry(0.22, 0.22, 0.06, 16));
  const valveGeo = G(new CylinderGeometry(0.07, 0.07, 0.32, 10));
  const armGeo = G(new BoxGeometry(0.34, 0.16, 0.5));
  const barGeo = G(new BoxGeometry(0.05, 1.3, 0.04));
  const podMat = M(new MeshStandardMaterial({ color: 0x1a1d21, metalness: 0.5, roughness: 0.55 }));
  const valveMat = M(new MeshStandardMaterial({ color: 0x2d4f8f, metalness: 0.5, roughness: 0.4 }));
  const pods = new Group();
  body.add(pods);
  for (const sx of [-1, 1]) {
    for (const pz of [0.68, -0.52]) {
      const g = new Group();
      g.position.set(sx * 1.4, -0.08, pz);
      g.rotation.y = Math.PI / 8; // flat faces front/back like the reference
      pods.add(g);
      g.add(new Mesh(podGeo, podMat));
      for (const by of [-0.62, 0.0, 0.6]) { const b = new Mesh(bandGeo, silver); b.position.y = by; g.add(b); }
      const capm = new Mesh(capGeo, silver2); capm.position.y = 0.7; g.add(capm);
      for (let k = 0; k < 8; k += 2) { const th = (k * Math.PI) / 4 + Math.PI / 8 - Math.PI / 8; const bar = new Mesh(barGeo, silver); bar.position.set(Math.sin(th) * 0.625, 0, Math.cos(th) * 0.625); bar.rotation.y = th; g.add(bar); }
      const h = new Mesh(hatchGeo, black); h.position.y = 0.76; g.add(h);
      const v = new Mesh(valveGeo, valveMat); v.position.set(0.0, 0.88, 0); v.rotation.z = 0.5; g.add(v);
      const arm = new Mesh(armGeo, silver2); arm.position.set(sx * 0.82, 0.25, pz); body.add(arm);
    }
  }

  // ---------- rear hull (z -0.9 .. -5.0)
  const rearAll = profile(
    [
      [-0.85, 0.74, 0.88, -0.62, 3.0, 3.0],
      [-1.35, 1.25, 1.04, -0.66, 3.0, 3.2],
      [-2.0, 1.55, 1.08, -0.68, 3.2, 3.4],
      [-4.2, 1.56, 1.02, -0.64, 3.2, 3.4],
      [-4.75, 1.4, 0.9, -0.55, 3.0, 3.0],
      [-5.0, 1.05, 0.7, -0.38, 2.6, 2.6],
      [-5.04, 0.05, 0.2, 0.1, 2.2, 2.2],
    ],
    7,
  );
  add(loft(rearAll, 32, (c, n) => (c.z < -4.97 && n.z < -0.5 ? "black" : "silver"), KEYS), MATS);
  add(loftPatch(rearAll, -0.95, -1.45, 0.25, PI - 0.25, 24, 0.012), blue); // dorsal band
  add(loftPatch(rearAll, -4.55, -4.95, -0.5, 0.5, 8, 0.012), blue); // rear side trims
  add(loftPatch(rearAll, -4.55, -4.95, PI - 0.5, PI + 0.5, 8, 0.012), blue);
  add(loftPatch(rearAll, -1.6, -4.4, -PI / 2 - 0.5, -PI / 2 + 0.5, 8, 0.01), silver2);
  for (const zc of [-2.4, -3.6]) add(loftPatch(rearAll, zc - 0.03, zc + 0.03, 0.0, PI, 32, 0.014), silver2);
  // dorsal collar where the pipes enter
  const collar = add(new BoxGeometry(1.1, 0.34, 0.5), blue);
  collar.position.set(0, 1.1, -1.12); collar.rotation.x = -0.32;
  // raised dorsal fairing with twin spikes (top view grooves)
  const fairing = add(new BoxGeometry(0.66, 0.14, 2.1), silver);
  fairing.position.set(0, 1.08, -2.75);
  for (const sx of [-1, 1]) {
    const spike = add(new ConeGeometry(0.05, 1.9, 8), silver2);
    spike.rotation.x = -Math.PI / 2; spike.position.set(sx * 0.48, 1.04, -2.6);
  }
  // ventral keel / landing-gear fairing
  const keel = profile([[-1.3, 0.3, -0.5, -0.62, 3, 3], [-1.9, 0.5, -0.5, -1.1, 3, 3], [-3.5, 0.5, -0.5, -1.18, 3, 3], [-4.15, 0.12, -0.52, -0.72, 3, 3]], 4);
  add(loft(keel, 20, () => "silver2", KEYS), MATS);
  // rear thruster slots (blue glow)
  const glowBlue = M(new MeshBasicMaterial({ color: 0x4a8dff }));
  for (const y of [0.32, 0.08]) {
    const slot = add(new BoxGeometry(1.2, 0.11, 0.05), glowBlue);
    slot.position.set(0, y, -5.02);
  }
  const trim = add(new BoxGeometry(1.7, 0.03, 0.04), silver);
  trim.position.set(0, 0.2, -5.03);

  // ---------- engine nacelles on short pylons at the rear corners
  const plumeMat = M(new MeshBasicMaterial({ color: 0x6aa8ff, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
  const plumes: Mesh[] = [];
  const nacGeo = G(new CylinderGeometry(0.62, 0.62, 2.1, 24));
  const nacRear = G(new CylinderGeometry(0.52, 0.6, 0.3, 24));
  const intakeRing = G(new TorusGeometry(0.46, 0.07, 8, 28));
  const intakeDisc = G(new CircleGeometry(0.42, 24));
  const ringBlueMat = M(new MeshBasicMaterial({ color: 0x3f7dff }));
  const pipeGeo = G(new CylinderGeometry(0.075, 0.075, 1.6, 8));
  const bandN = G(new CylinderGeometry(0.645, 0.645, 0.12, 24));
  for (const sx of [-1, 1]) {
    const nx = sx * 2.4, ny = 0.18;
    const n1 = add(nacGeo, silver); n1.rotation.x = Math.PI / 2; n1.position.set(nx, ny, -2.55);
    for (const bz of [-1.65, -3.45]) { const b = add(bandN, dark); b.rotation.x = Math.PI / 2; b.position.set(nx, ny, bz); }
    const n2 = add(nacRear, dark); n2.rotation.x = Math.PI / 2; n2.position.set(nx, ny, -3.75);
    // front intake (glowing blue ring like the reference front view)
    const fr = add(intakeRing, ringBlueMat); fr.position.set(nx, ny, -1.49);
    const fd = add(intakeDisc, black); fd.position.set(nx, ny, -1.5);
    const core = add(new CircleGeometry(0.14, 16), ringBlueMat); core.position.set(nx, ny, -1.48);
    // rear exhaust
    const rd = add(new CircleGeometry(0.42, 24), black); rd.rotation.y = Math.PI; rd.position.set(nx, ny, -3.905);
    const rr = add(intakeRing, ringBlueMat); rr.position.set(nx, ny, -3.915);
    const rc = add(new CircleGeometry(0.16, 16), glowBlue); rc.rotation.y = Math.PI; rc.position.set(nx, ny, -3.92);
    const plume = new Mesh(G(new ConeGeometry(0.36, 0.7, 16, 1, true)), plumeMat);
    plume.rotation.x = -Math.PI / 2; plume.position.set(nx, ny, -4.27); plume.userData.keep = true; body.add(plume); plumes.push(plume);
    // thin pipes above / below
    for (const py of [0.72, -0.4]) { const p = add(pipeGeo, silver2); p.rotation.x = Math.PI / 2; p.position.set(nx - sx * 0.12, ny + py - 0.18 + (py > 0 ? 0.08 : 0), -3.9); }
    // pylon + vent box between hull and nacelle
    const pylon = add(new BoxGeometry(0.75, 0.62, 1.7), dark); pylon.position.set(sx * 1.75, 0.12, -2.5);
    const vent = add(new BoxGeometry(0.06, 0.4, 1.1), black); vent.position.set(sx * 2.13 - sx * 0.0, 0.12, -2.5);
    const pTop = add(new BoxGeometry(0.85, 0.08, 1.8), silver); pTop.position.set(sx * 1.78, 0.46, -2.5);
  }


  // ---------- merge the static body into one mesh per material (few draw calls on phones)
  {
    body.updateMatrixWorld(true);
    const perMat = new Map<Material, BufferGeometry[]>();
    const remove: Mesh[] = [];
    body.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || m.userData.keep) return;
      const g = m.geometry.index ? m.geometry.clone() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
      if (!g.index) {
        const n = g.getAttribute("position").count;
        g.setIndex([...Array(n).keys()]);
      }
      const mm = m.material;
      if (Array.isArray(mm)) {
        const index = g.index!.array;
        for (const grp of g.groups) {
          const mat = mm[grp.materialIndex ?? 0];
          const sub = new BufferGeometry();
          sub.setAttribute("position", g.getAttribute("position"));
          sub.setAttribute("normal", g.getAttribute("normal"));
          sub.setIndex(Array.from(index.slice(grp.start, grp.start + grp.count)));
          (perMat.get(mat) ?? perMat.set(mat, []).get(mat)!).push(sub);
        }
      } else {
        g.clearGroups();
        (perMat.get(mm) ?? perMat.set(mm, []).get(mm)!).push(g);
      }
      remove.push(m);
    });
    for (const m of remove) m.removeFromParent();
    const keep = new Set<BufferGeometry>();
    body.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.userData.keep) keep.add(m.geometry); });
    for (const g of geos.splice(0)) { if (keep.has(g)) geos.push(g); else g.dispose(); }
    for (const [mat, list] of perMat) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      G(merged);
      body.add(new Mesh(merged, mat));
    }
  }

  // ---------- mining arm + laser head (front, under the cockpit)
  const head = new Group();
  ship.add(head);
  const orange = M(new MeshStandardMaterial({ color: 0xd9822b, metalness: 0.35, roughness: 0.45, emissive: 0x000000 }));
  const armDark = M(new MeshStandardMaterial({ color: 0x2b2f35, metalness: 0.6, roughness: 0.45, emissive: 0x000000 }));
  const hose = M(new MeshStandardMaterial({ color: 0x15171a, metalness: 0.2, roughness: 0.7, emissive: 0x000000 }));
  const headMats = [orange, armDark, hose];
  const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const shoulder = P(0, -0.98, 4.1), elbow = P(0, -0.66, 5.3), wrist = P(0, -0.9, 5.85);
  const seg = (a: Vector3, b: Vector3, w: number, h: number, mat: Material) => {
    const len = a.distanceTo(b);
    const m = new Mesh(G(new BoxGeometry(w, h, len)), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b.x, b.y, b.z);
    // lookAt on a Mesh points +z towards target when parent is identity
    head.add(m);
    return m;
  };
  const mount = new Mesh(G(new BoxGeometry(0.5, 0.22, 0.7)), armDark); mount.position.set(0, -0.86, 4.1); head.add(mount);
  seg(shoulder, elbow, 0.22, 0.2, orange);
  seg(elbow, wrist, 0.18, 0.18, armDark);
  const jointGeo = G(new CylinderGeometry(0.15, 0.15, 0.3, 16));
  for (const j of [shoulder, elbow, wrist]) { const m = new Mesh(jointGeo, j === elbow ? orange : armDark); m.rotation.z = Math.PI / 2; m.position.copy(j); head.add(m); }
  const hoseCurve = new CatmullRomCurve3([P(0.16, -0.84, 3.7), P(0.22, -0.5, 4.6), P(0.18, -0.42, 5.3), P(0.12, -0.62, 5.75), P(0.08, -0.85, 5.95)]);
  head.add(new Mesh(G(new TubeGeometry(hoseCurve, 24, 0.055, 8, false)), hose));
  // laser head: gimbal ring + emitter, pointing forward-down
  const laser = new Group();
  laser.position.copy(wrist).add(P(0, -0.12, 0.18));
  laser.rotation.x = 0.75; // tilt the emitter down/forward
  head.add(laser);
  const gimbal = new Mesh(G(new TorusGeometry(0.34, 0.05, 8, 24)), orange); gimbal.rotation.x = Math.PI / 2; laser.add(gimbal);
  const housing = new Mesh(G(new CylinderGeometry(0.2, 0.26, 0.5, 16)), armDark); housing.rotation.x = Math.PI / 2; housing.position.z = 0.05; laser.add(housing);
  const nozzle = new Mesh(G(new CylinderGeometry(0.1, 0.17, 0.24, 16)), orange); nozzle.rotation.x = Math.PI / 2; nozzle.position.z = 0.38; laser.add(nozzle);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const prong = new Mesh(G(new BoxGeometry(0.04, 0.04, 0.36)), armDark);
    prong.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.3); laser.add(prong);
  }
  const emitterMat = M(new MeshBasicMaterial({ color: 0xbfe2ff }));
  const emitter = new Mesh(G(new CircleGeometry(0.08, 16)), emitterMat); emitter.position.z = 0.51; laser.add(emitter);
  const beamMat = M(new MeshBasicMaterial({ color: 0xffb547, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
  const beam = new Mesh(G(new CylinderGeometry(0.03, 0.1, 3.0, 8, 1, true)), beamMat);
  beam.rotation.x = Math.PI / 2; beam.position.z = 2.0; beam.visible = false; laser.add(beam);
  const slotAnchor = new Object3D(); slotAnchor.position.z = 0.1; laser.add(slotAnchor);
  // fat-finger hit area (invisible)
  const hit = new Mesh(G(new BoxGeometry(1.0, 1.2, 2.6)), M(new MeshBasicMaterial({ visible: false })));
  hit.position.set(0, -0.8, 5.1); head.add(hit);

  // anchors for DOM labels
  const headAnchor = new Object3D(); headAnchor.position.set(0, -0.4, 5.95); ship.add(headAnchor);
  const cargoAnchor = new Object3D(); cargoAnchor.position.set(1.4, 1.05, 0.08); ship.add(cargoAnchor);
  const cargoAnchorL = new Object3D(); cargoAnchorL.position.set(-1.4, 1.05, 0.08); ship.add(cargoAnchorL);

  // center & scale: model spans z -5.0 .. 6.5, scale to the old scene's framing
  ship.scale.setScalar(0.62);
  ship.position.set(0, 0.1, -0.35);

  let triangles = 0;
  ship.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && m.geometry && (m.material as MeshBasicMaterial).visible !== false) {
      const g = m.geometry;
      triangles += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
    }
  });
  return { ship, head, headMats, emitterMat, beam, beamMat, slotAnchor, headAnchor, cargoAnchor, cargoAnchorL, plumes, plumeMat, geos, mats, triangles };
}
