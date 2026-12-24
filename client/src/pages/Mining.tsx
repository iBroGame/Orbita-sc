import { useEffect, useState } from "react";
import miningJson from "@data/mining.json";
import refineryJson from "@data/refinery.json";
import type { MiningCatalog } from "@shared/mining";
import type { RefineryCatalog } from "@shared/refinery";
import { apiGet } from "../api";
import { useI18n } from "../i18n";
import { useOres } from "./MiningOres";
import { Signatures } from "./MiningSignatures";
import { RefineryTimers } from "../components/RefineryTimers";
import { WhereToSellPanel } from "../components/WhereToSellPanel";
import { useRefineryTimers } from "../state/timersStore";
import { MiningControlDeck } from "../components/MiningControlDeck";

const miningFallback = miningJson as MiningCatalog;
const refineryFallback = refineryJson as RefineryCatalog;
type LeanMiningTab = "timers" | "signatures";

export function MiningPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<LeanMiningTab>("timers");
  const [catalog, setCatalog] = useState(miningFallback);
  const ores = useOres();
  const [refinery, setRefinery] = useState(refineryFallback);
  const { jobs: timerJobs, readyCount } = useRefineryTimers();

  useEffect(() => {
    apiGet<MiningCatalog>("/api/mining/catalog").then(setCatalog).catch(() => undefined);
    apiGet<RefineryCatalog>("/api/refinery/catalog").then(setRefinery).catch(() => undefined);
  }, []);

  return (
    <section className="minepage stack" data-testid="mining-page">
      <div className="mfd-topbar">
        <div className="mfd-ship-id">
          <span className="mfd-ship-name mono">{t.mining.title}</span>
        </div>
      </div>
      <div className="mfd-nav mining-two-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-pressed={tab === "timers"}
          data-testid="mining-tab-timers"
          onClick={() => setTab("timers")}
        >
          <span>{t.timers.title}</span>
          {timerJobs.length > 0 ? (
            <span className={readyCount > 0 ? "tab-badge ready" : "tab-badge"}>{timerJobs.length}</span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-pressed={tab === "signatures"}
          data-testid="mining-tab-signatures"
          onClick={() => setTab("signatures")}
        >
          <span>{t.mining.tabs.signatures}</span>
        </button>
      </div>
      <MiningControlDeck />
      <WhereToSellPanel category="mining" />
      {tab === "timers" ? <RefineryTimers refinery={refinery} /> : <Signatures catalog={catalog} ores={ores} />}
    </section>
  );
}
