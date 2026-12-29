import { useEffect, useState } from "react";
import { useI18n } from "../i18n";

declare global {
  interface Window {
    OrbitaNative?: {
      vibrate?: (ms: number) => void;
      getPlatform?: () => string;
      checkForUpdates?: (lang: string) => void;
      setUiLang?: (lang: string) => void;
    };
  }
}

export function AboutPage() {
  const { t, lang } = useI18n();
  // v1.2.15: the APK exposes a native update checker; show the button only inside the APK.
  const [nativeUpdater, setNativeUpdater] = useState(false);
  useEffect(() => {
    try {
      setNativeUpdater(typeof window.OrbitaNative?.checkForUpdates === "function");
    } catch {
      setNativeUpdater(false);
    }
  }, []);
  return (
    <section>
      <p className="kicker">{t.about.kicker}</p>
      <h1>{t.about.title}</h1>
      <div className="panel stack">
        <p>{t.about.p1}</p>
        <p>{t.about.p2}</p>
        <p>{t.about.p3}</p>
        <p>{t.about.p4}</p>
      </div>
      {nativeUpdater ? (
        <div className="panel stack about-updates" data-testid="about-updates">
          <button
            type="button"
            className="mfd-btn"
            data-testid="about-check-updates"
            onClick={() => {
              try {
                window.OrbitaNative?.checkForUpdates?.(lang);
              } catch {
                /* ignore */
              }
            }}
          >
            {t.about.checkUpdates}
          </button>
        </div>
      ) : null}
      <div className="panel stack about-support" data-testid="about-support">
        <h2>{t.about.supportTitle}</h2>
        <p>{t.about.supportText}</p>
        <a
          className="mfd-btn about-support-btn"
          href="https://boosty.to/ibrogame"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="about-support-boosty"
        >
          {t.about.supportBtn}
        </a>
      </div>
      <div className="panel stack">
        <h2>{t.about.legalTitle}</h2>
        <p>{t.about.legal}</p>
        <h2>{t.about.dataTitle}</h2>
        <p>{t.about.data}</p>
        <h2>{t.about.offlineTitle}</h2>
        <p>{t.about.offline}</p>
      </div>
    </section>
  );
}
