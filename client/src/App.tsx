import { useEffect, useState } from "react";
import { useI18n, type Lang } from "./i18n";
import { AboutPage } from "./pages/About";
import { FlightPage } from "./pages/Flight";
import { MiningPage } from "./pages/Mining";
import { SalvagePage } from "./pages/Salvage";
import { useRefineryTimers } from "./state/timersStore";

export type RouteId = "flight" | "mining" | "salvage" | "about";

function readRoute(): RouteId {
  const hash = location.hash.replace(/^#/, "");
  const path = hash && hash !== "/" ? hash : location.pathname;
  if (path.includes("mining")) return "mining";
  if (path.includes("salvage")) return "salvage";
  if (path.includes("about")) return "about";
  return "flight";
}

function go(event: { preventDefault: () => void }, route: RouteId) {
  event.preventDefault();
  const next = route === "flight" ? "/#/" : `/#/${route}`;
  history.pushState(null, "", next);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function App() {
  const { t, lang, setLang } = useI18n();
  const [route, setRoute] = useState<RouteId>(readRoute);
  const [offline, setOffline] = useState(!navigator.onLine);
  const { jobs: timerJobs, readyCount } = useRefineryTimers();

  useEffect(() => {
    const sync = () => setRoute(readRoute());
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("popstate", sync);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    document.title = `Orbita — ${t.meta[route]}`;
  }, [route, t]);

  // Keep screen awake on mobile browsers via Screen Wake Lock API (APK also enforces native FLAG_KEEP_SCREEN_ON)
  useEffect(() => {
    let sentinel: { release?: () => Promise<void> } | null = null;
    let active = true;

    async function requestWakeLock() {
      if (!active || typeof navigator === "undefined") return;
      const wl = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release?: () => Promise<void> }> } }).wakeLock;
      if (!wl || document.visibilityState !== "visible") return;
      try {
        sentinel = await wl.request("screen");
      } catch {
        // Wake Lock may be unavailable in non-HTTPS or low-battery mode; native APK still holds FLAG_KEEP_SCREEN_ON
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    const onFocus = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };

    void requestWakeLock();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      void sentinel?.release?.().catch(() => undefined);
    };
  }, []);

  return (
    <div className={`shell route-${route}`} data-route={route}>
      <a className="skip" href="#main">
        Orbita
      </a>
      <aside className="sidebar">
        <Brand />
        <div className="side-sub mono">ORBITASC.COM · MFD TERMINAL</div>
        <nav className="side-nav" aria-label={t.nav.flight}>
          <NavLinks route={route} timerCount={timerJobs.length} readyCount={readyCount} />
        </nav>
        <div className="side-foot">
          <div className="side-foot-row">
            <LangSwitch lang={lang} setLang={setLang} label={t.lang.label} />
            <a
              href="/#/about"
              className="topbar-info"
              data-testid="nav-about-side"
              aria-current={route === "about" ? "page" : undefined}
              aria-label={t.nav.about}
              title={t.nav.about}
              onClick={(event) => go(event, "about")}
            >
              i
            </a>
          </div>
        </div>
      </aside>
      <header className="topbar">
        <div className="topbar-row">
          <Brand />
          <div className="topbar-right">
            <a
              href="/#/about"
              className="topbar-info"
              data-testid="nav-about-top"
              aria-current={route === "about" ? "page" : undefined}
              aria-label={t.nav.about}
              title={t.nav.about}
              onClick={(event) => go(event, "about")}
            >
              i
            </a>
            <LangSwitch lang={lang} setLang={setLang} label={t.lang.label} />
          </div>
        </div>
        <TechLine />
      </header>
      <main id="main" className="content">
        {offline ? <div className="banner">{t.shell.offline}</div> : null}
        {route === "flight" ? <FlightPage /> : null}
        {route === "mining" ? <MiningPage /> : null}
        {route === "salvage" ? <SalvagePage /> : null}
        {route === "about" ? <AboutPage /> : null}
        <footer className="community-footer" data-testid="community-footer">
          <span>{t.footer.community}</span>
        </footer>
      </main>
      <nav className="tabbar" aria-label={t.nav.flight}>
        <NavLinks route={route} timerCount={timerJobs.length} readyCount={readyCount} />
      </nav>
    </div>
  );
}

function Brand() {
  return (
    <a className="brand" href="/#/" onClick={(event) => go(event, "flight")} aria-label="Orbita">
      <Mark />
      <span className="brand-stack">
        <span className="brand-name">ORBITA</span>
        <span className="brand-domain">MFD · COMPANION</span>
      </span>
    </a>
  );
}

function Mark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="brand-mark">
      <polygon points="10,4 38,4 44,10 44,38 38,44 10,44 4,38 4,10" fill="#0a121a" stroke="#38d6f5" strokeOpacity="0.45" strokeWidth="1.2" />
      <circle cx="24" cy="24" r="13" fill="none" stroke="#d8e6ee" strokeOpacity="0.7" strokeWidth="1.4" />
      <ellipse cx="24" cy="24" rx="19" ry="6" fill="none" stroke="#38d6f5" strokeWidth="1.5" transform="rotate(-32 24 24)" />
      <circle cx="24" cy="24" r="3" fill="#f5a623" />
      <circle cx="38" cy="14" r="2.2" fill="#38d6f5" />
    </svg>
  );
}

function TechLine() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const utc = now.toISOString().slice(11, 19);
  return (
    <div className="techline" aria-hidden="true">
      <span>ORBITA · SC 4.10 / API 5.0</span>
      <i className="tl-hatch" />
      <span className="mono">{utc} UTC</span>
    </div>
  );
}

function LangSwitch({ lang, setLang, label }: { lang: Lang; setLang: (lang: Lang) => void; label: string }) {
  return (
    <div className="langs" role="group" aria-label={label}>
      <button type="button" data-testid="lang-en" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
        EN
      </button>
      <button type="button" data-testid="lang-ru" aria-pressed={lang === "ru"} onClick={() => setLang("ru")}>
        RU
      </button>
    </div>
  );
}

type IconName = "flight" | "mine" | "salvage";

function NavLinks({
  route,
  timerCount = 0,
  readyCount = 0,
}: {
  route: RouteId;
  timerCount?: number;
  readyCount?: number;
}) {
  const { t } = useI18n();
  const items: Array<{ id: RouteId; label: string; icon: IconName }> = [
    { id: "flight", label: t.nav.flight, icon: "flight" },
    { id: "mining", label: t.nav.mining, icon: "mine" },
    { id: "salvage", label: t.nav.salvage, icon: "salvage" },
  ];
  return (
    <>
      {items.map((item) => (
        <a
          key={item.id}
          href={item.id === "flight" ? "/#/" : `/#/${item.id}`}
          data-testid={`nav-${item.id}`}
          aria-current={route === item.id ? "page" : undefined}
          onClick={(event) => go(event, item.id)}
        >
          <NavIcon name={item.icon} />
          <span>{item.label}</span>
          {item.id === "mining" && timerCount > 0 ? (
            <span className={readyCount > 0 ? "nav-badge ready" : "nav-badge"}>{timerCount}</span>
          ) : null}
        </a>
      ))}
    </>
  );
}

function NavIcon({ name }: { name: IconName }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "flight") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 5v3M12 16v3M5 12h3M16 12h3" />
        <polygon points="12,9 14.5,14 12,13 9.5,14" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (name === "mine") {
    return (
      <svg {...common}>
        <path d="M8 3h8l-1 5H9z M12 8v3 M10 11h4 M12 11l-1.5 3M12 11l1.5 3" />
        <path d="M4 21l2-5 4-2 4 1 4-1 2 4-1 3z" />
      </svg>
    );
  }
  // salvage dual-beam claw
  return (
    <svg {...common}>
      <path d="M6 4v7l4 4 M18 4v7l-4 4 M10 15h4 M12 15v5 M8 20h8" />
    </svg>
  );
}
