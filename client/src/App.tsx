import { useEffect, useState } from "react";
import { useI18n, type Lang } from "./i18n";
import { AboutPage } from "./pages/About";
import { FlightPage } from "./pages/Flight";
import { MiningPage } from "./pages/Mining";
import { SalvagePage } from "./pages/Salvage";
import { useRefineryTimers } from "./state/timersStore";
import { isHostedOrbita, routeHref, watchConnectivity } from "./pwa";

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
  const next = routeHref(route);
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
    window.addEventListener("popstate", sync);
    const stop = watchConnectivity(setOffline);
    return () => {
      window.removeEventListener("popstate", sync);
      stop();
    };
  }, []);

  useEffect(() => {
    document.title = `Orbita — ${t.meta[route]}`;
  }, [route, t]);

  // Keep screen awake on mobile browsers via Screen Wake Lock API (APK also enforces native FLAG_KEEP_SCREEN_ON).
  // iOS Safari / Home Screen apps support it from iOS 16.4 and drop the lock whenever the page is hidden,
  // so it is re-requested on visibilitychange, focus and pageshow. Every call is guarded: unsupported
  // browsers, non-HTTPS LAN pages (plain http:// from the PC bridge) and low-power mode just skip it.
  useEffect(() => {
    type Sentinel = { released?: boolean; release?: () => Promise<void>; addEventListener?: (type: "release", cb: () => void) => void };
    let sentinel: Sentinel | null = null;
    let pending = false;
    let active = true;

    async function requestWakeLock() {
      if (!active || pending || typeof navigator === "undefined" || typeof document === "undefined") return;
      const wl = (navigator as Navigator & { wakeLock?: { request?: (type: "screen") => Promise<Sentinel> } }).wakeLock;
      if (!wl || typeof wl.request !== "function" || document.visibilityState !== "visible") return;
      if (sentinel && !sentinel.released) return;
      pending = true;
      try {
        const lock = await wl.request("screen");
        if (!active) {
          await lock?.release?.();
          return;
        }
        sentinel = lock ?? null;
        lock?.addEventListener?.("release", () => {
          if (sentinel === lock) sentinel = null;
        });
      } catch {
        // NotAllowedError (battery saver, permissions policy) or no secure context: ignore, never throw.
        sentinel = null;
      } finally {
        pending = false;
      }
    }

    const reacquire = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };

    void requestWakeLock();
    document.addEventListener("visibilitychange", reacquire);
    window.addEventListener("focus", reacquire);
    window.addEventListener("pageshow", reacquire);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", reacquire);
      window.removeEventListener("focus", reacquire);
      window.removeEventListener("pageshow", reacquire);
      try {
        void sentinel?.release?.()?.catch(() => undefined);
      } catch {
        /* ignore */
      }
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
              href={routeHref("about")}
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
              href={routeHref("about")}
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
        {offline ? (
          isHostedOrbita() ? (
            <div className="pwa-offline" role="status" data-testid="offline-banner">
              <div>
                <strong>{lang === "ru" ? "Нет подключения к сети" : "You're offline"}</strong>
                {lang === "ru"
                  ? "Приложение открыто из памяти устройства. Данные игры и обновления появятся, когда связь восстановится."
                  : "The app is open from this device. Game data and updates will return when you reconnect."}
              </div>
            </div>
          ) : (
            <div className="banner">{t.shell.offline}</div>
          )
        ) : null}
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
    <a className="brand" href={routeHref("flight")} onClick={(event) => go(event, "flight")} aria-label="Orbita">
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
          href={routeHref(item.id)}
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
