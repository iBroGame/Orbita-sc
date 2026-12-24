// Exports the procedural Prospector fan model to GLB (for reuse in other tools) and prints its triangle count.
// Usage: npx tsx scripts/export-prospector-glb.ts [out.glb]
import { writeFileSync } from "node:fs";
import { Scene } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { buildProspector } from "../client/src/components/prospector/model";

// Node has Blob but no FileReader; GLTFExporter only needs readAsArrayBuffer / readAsDataURL.
class NodeFileReader {
  result: ArrayBuffer | string | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.(); });
  }
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((buf) => {
      this.result = "data:" + (blob.type || "application/octet-stream") + ";base64," + Buffer.from(buf).toString("base64");
      this.onloadend?.();
    });
  }
}
(globalThis as unknown as { FileReader: unknown }).FileReader = NodeFileReader;

const out = process.argv[2] ?? "previews/prospector3d/v2/prospector.glb";
const model = buildProspector();
model.beam.removeFromParent();
model.ship.traverse((o) => { if ((o as { material?: { visible?: boolean } }).material?.visible === false) o.visible = false; });
const scene = new Scene();
scene.add(model.ship);
new GLTFExporter().parse(
  scene,
  (res) => {
    writeFileSync(out, Buffer.from(res as ArrayBuffer));
    console.log("triangles", model.triangles, "meshes", countMeshes(), "glb bytes", (res as ArrayBuffer).byteLength, "->", out);
  },
  (err) => { console.error(err); process.exit(1); },
  { binary: true, onlyVisible: true },
);
function countMeshes() { let n = 0; model.ship.traverse((o) => { if ((o as { isMesh?: boolean }).isMesh) n++; }); return n; }
