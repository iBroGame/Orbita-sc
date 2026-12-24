import { useI18n } from "../i18n";

export function AboutPage() {
  const { t } = useI18n();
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
