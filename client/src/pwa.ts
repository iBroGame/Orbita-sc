import "./pwa.css";

/** The public hosted copy. The same build also runs in the APK and on the PC bridge. */
export function isHostedOrbita(): boolean {
  return typeof location !== "undefined" &&
    (location.pathname === "/orbita" || location.pathname === "/orbita/" || location.pathname === "/orbita/index.html");
}

export function routeHref(route: string): string {
  const hash = route === "flight" ? "/" : "/" + route;
  if (isHostedOrbita()) return "/orbita/" + location.search + "#" + hash;
  return "/#" + hash;
}

export type Connectivity = { offline: boolean };

function standalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function platform(): "ios" | "android" | "desktop" {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export function watchConnectivity(listener: (offline: boolean) => void): () => void {
  let active = true;
  let offline = !navigator.onLine;
  let checking = false;
  let recheck = false;

  const set = (value: boolean) => {
    if (!active) return;
    offline = value;
    listener(value);
  };

  const check = async () => {
    if (!navigator.onLine) {
      set(true);
      return;
    }
    if (!isHostedOrbita()) {
      set(false);
      return;
    }
    if (checking) {
      recheck = true;
      return;
    }
    checking = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      // HEAD is not handled by the service worker and always reaches the server.
      const response = await fetch("/orbita/", {
        method: "HEAD",
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      set(!navigator.onLine || response.status >= 500);
    } catch {
      set(true);
    } finally {
      window.clearTimeout(timer);
      checking = false;
      if (recheck && active) {
        recheck = false;
        void check();
      }
    }
  };

  const onOffline = () => set(true);
  const onOnline = () => void check();
  const onMessage = (event: MessageEvent) => {
    const data = event.data as { type?: string; offline?: boolean } | null;
    if (data?.type === "orbita-connectivity" && typeof data.offline === "boolean") {
      set(data.offline || !navigator.onLine);
    }
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") void check();
  };

  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  const hosted = isHostedOrbita();
  let timer: number | undefined;
  if (hosted) {
    navigator.serviceWorker?.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    void check();
    timer = window.setInterval(() => {
      if (offline && document.visibilityState === "visible") void check();
    }, 5000);
  }

  return () => {
    active = false;
    window.removeEventListener("offline", onOffline);
    window.removeEventListener("online", onOnline);
    if (hosted) {
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    }
    if (timer !== undefined) window.clearInterval(timer);
  };
}

let visitSent = false;

function countVisit() {
  if (visitSent || !navigator.onLine) return;
  if (location.hostname !== "office.aibrogame.com") return;
  visitSent = true;
  const params = new URLSearchParams({
    platform: platform(),
    mode: standalone() ? "standalone" : "browser",
  });
  // Automated verification is logged separately and excluded from visit totals.
  if (navigator.webdriver) params.set("test", "1");
  void fetch("/orbita/visit?" + params.toString(), {
    method: "GET",
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  }).catch(() => undefined);
}

export function startPwa(production: boolean) {
  const hosted = isHostedOrbita();
  if (hosted) {
    document.documentElement.classList.add("orbita-web");
    const updateDisplay = () => document.documentElement.classList.toggle("orbita-standalone", standalone());
    updateDisplay();
    window.matchMedia("(display-mode: standalone)").addEventListener?.("change", updateDisplay);
    if (production && location.hostname === "office.aibrogame.com") countVisit();
  }

  if (production && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      const registration = hosted
        ? navigator.serviceWorker.register("/orbita/sw.js", { scope: "/orbita/", updateViaCache: "none" })
        : navigator.serviceWorker.register("./sw.js");
      void registration
        .then((reg) => {
          if (!hosted) return;
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible" && navigator.onLine) void reg.update().catch(() => undefined);
          });
        })
        .catch(() => undefined);
    });
  }
}
