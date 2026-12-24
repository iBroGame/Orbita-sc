// Per-ship 3D view for the Fit tab.
// Each hand-built model lives in its own folder (components/<ship>/model.ts + scene) and is loaded lazily,
// so ships without a model cost nothing. To add one: build the model in the Prospector v2 style
// (own geometry from public reference shots, no game files), then add an entry to MODELS below.
import type { ReactNode } from "react";
import { useI18n } from "../i18n";
import { Ship3D } from "./Ship3D";

interface ModelProps {
  name: string;
  cargoScu: number;
}

/** Fit-tab ship id → renderer. Keys are ids from data/ships.json. */
const MODELS: Record<string, (props: ModelProps & { hintLit: string }) => ReactNode> = {
  prospector: ({ name, cargoScu, hintLit }) => <Ship3D name={name} cargoScu={cargoScu} laserSize={1} hintLit={hintLit} />,
};

export function hasShipModel(shipId: string): boolean {
  return shipId in MODELS;
}

export interface ShipModelViewProps extends ModelProps {
  shipId: string;
  crew?: number;
  slots?: number;
}

export function ShipModelView({ shipId, name, cargoScu, crew, slots }: ShipModelViewProps) {
  const { t, lang } = useI18n();
  const render = MODELS[shipId];
  if (render) return <>{render({ name, cargoScu, hintLit: t.fit.model.hintLit })}</>;
  const n = (v: number) => v.toLocaleString(lang === "ru" ? "ru-RU" : "en-US");
  return (
    <div className="tpanel ship-model-fallback" data-testid="ship-model-fallback">
      <div className="thead">
        <span>
          {name} · {t.fit.model.title}
        </span>
      </div>
      <div className="smf-body">
        <ShipSilhouette label={name} />
        <dl className="smf-stats">
          {cargoScu > 0 ? (
            <div>
              <dt>{t.fit.model.cargo}</dt>
              <dd>
                {n(cargoScu)} {t.common.scu}
              </dd>
            </div>
          ) : null}
          {crew ? (
            <div>
              <dt>{t.fit.model.crew}</dt>
              <dd>{crew}</dd>
            </div>
          ) : null}
          {slots ? (
            <div>
              <dt>{t.fit.model.slots}</dt>
              <dd>{slots}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      <div className="tline">{t.fit.model.soon}</div>
    </div>
  );
}

/** Neutral top-view schematic, used for every ship that has no hand-built model yet. */
function ShipSilhouette({ label }: { label: string }) {
  return (
    <svg className="smf-svg" viewBox="0 0 120 120" role="img" aria-label={label}>
      <g fill="rgba(111,227,255,0.06)" stroke="#6fe3ff" strokeWidth="1.3" strokeLinejoin="round" opacity="0.85">
        <path d="M60 8 Q68 10 70 26 L72 52 L104 70 L106 82 L72 78 L70 98 L80 108 L80 112 L60 108 L40 112 L40 108 L50 98 L48 78 L14 82 L16 70 L48 52 L50 26 Q52 10 60 8 Z" />
        <path d="M54 22 Q60 14 66 22 L66 34 L54 34 Z" fill="rgba(111,227,255,0.2)" />
        <path d="M60 40 L60 96" opacity="0.4" />
      </g>
      <path d="M52 112 L52 118 M68 112 L68 118" stroke="#f0b429" strokeWidth="2" opacity="0.8" />
    </svg>
  );
}
