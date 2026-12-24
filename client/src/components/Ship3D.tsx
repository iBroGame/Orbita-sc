import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import type { ShipSceneHandle } from "./prospector/scene";

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    return !!gl;
  } catch {
    return false;
  }
}

/** Static schematic (top view) used when WebGL is unavailable or the 3D chunk fails to load. */
function ProspectorSchematic({ label }: { label: string }) {
  return (
    <svg className="ship3d-fallback" viewBox="0 0 240 150" role="img" aria-label={label}>
      <g fill="none" stroke="#6fe3ff" strokeWidth="1.4" strokeLinejoin="round" opacity="0.9">
        <path d="M104 64 L104 22 Q104 8 120 8 Q136 8 136 22 L136 64 Z" fill="rgba(111,227,255,0.06)" />
        <path d="M108 20 Q120 10 132 20 L132 28 L108 28 Z" fill="rgba(111,227,255,0.18)" />
        <path d="M100 40 Q90 40 90 48 M140 40 Q150 40 150 48" />
        <rect x="110" y="62" width="20" height="38" fill="rgba(111,227,255,0.04)" />
        <path d="M110 64 L130 98 M130 64 L110 98" opacity="0.6" />
        {[[86, 72], [86, 92], [154, 72], [154, 92]].map(([cx, cy]) => (
          <polygon key={cx + "-" + cy} points={[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = (k * Math.PI) / 4 + Math.PI / 8; return (cx + Math.cos(a) * 10).toFixed(1) + "," + (cy + Math.sin(a) * 10).toFixed(1); }).join(" ")} />
        ))}
        <path d="M110 100 Q96 102 94 112 L94 136 Q94 144 104 144 L136 144 Q146 144 146 136 L146 112 Q144 102 130 100 Z" fill="rgba(111,227,255,0.06)" />
        <rect x="66" y="104" width="20" height="30" rx="5" />
        <rect x="154" y="104" width="20" height="30" rx="5" />
        <path d="M86 116 L94 116 M154 116 L146 116" />
        <path d="M120 8 L120 2" stroke="#f0b429" strokeWidth="2" />
        <circle cx="120" cy="2" r="2.5" stroke="#f0b429" />
      </g>
    </svg>
  );
}

export interface Ship3DProps {
  name: string;
  cargoScu: number;
  laserSize?: number;
  /** Override for the "laser slot is lit" hint (the Fit tab points elsewhere than the Mining tab). */
  hintLit?: string;
}

export function Ship3D({ name, cargoScu, laserSize, hintLit }: Ship3DProps) {
  const { t, lang } = useI18n();
  const text = t.mining.run.ship3d;
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<ShipSceneHandle | null>(null);
  const [failed, setFailed] = useState(() => (typeof document === "undefined" ? false : !webglAvailable()));
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem("orbita.ship3d") !== "off";
    } catch {
      return true;
    }
  });
  const [lit, setLit] = useState(false);

  const cargo = cargoScu > 0 ? (Number.isInteger(cargoScu) ? String(cargoScu) : cargoScu.toLocaleString(lang === "ru" ? "ru-RU" : "en-US")) + " " + t.common.scu : "";
  const labels = {
    cargo: cargo ? text.cargo + " " + cargo : "",
    laser: text.laser,
    laserActive: laserSize ? text.laserSlot + " · " + text.size + " " + laserSize : text.laserSlot,
  };
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  useEffect(() => {
    if (!open || failed) return;
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let visible = false;
    let started = false;
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

    const sync = () => {
      handleRef.current?.setActive(visible && !document.hidden);
    };
    const boot = async () => {
      if (started) return;
      started = true;
      try {
        const mod = await import("./prospector/scene");
        if (cancelled) return;
        handleRef.current = mod.createShipScene({
          host,
          labels: labelsRef.current,
          reducedMotion: reduced,
          onContextLost: () => setFailed(true),
          onHighlight: setLit,
        });
        sync();
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (visible) void boot();
        sync();
      },
      { rootMargin: "80px" },
    );
    io.observe(host);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      handleRef.current?.dispose();
      handleRef.current = null;
      setLit(false);
    };
  }, [open, failed]);

  useEffect(() => {
    handleRef.current?.setLabels(labels);
  }, [labels.cargo, labels.laser, labels.laserActive]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggle() {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem("orbita.ship3d", next ? "on" : "off");
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="tpanel cyan ship3d" data-testid="ship3d">
      <div className="thead withbtn">
        <span>{name} · {text.title}</span>
        <button type="button" className="ship3d-toggle" aria-expanded={open} onClick={toggle}>
          {open ? text.hide : text.show}
        </button>
      </div>
      {open ? (
        <>
          <div className="ship3d-stage" ref={hostRef} data-testid="ship3d-stage">
            {failed ? <ProspectorSchematic label={name} /> : null}
          </div>
          <div className="tline">{failed ? text.fallback : lit ? hintLit ?? text.hintLit : text.hint}</div>
        </>
      ) : null}
    </div>
  );
}
