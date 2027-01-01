import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (p: string) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

describe("v1.2.15 in-app APK updater", () => {
  const gradle = read("android-app/app/build.gradle.kts");
  const manifest = read("android-app/app/src/main/AndroidManifest.xml");
  const updater = read("android-app/app/src/main/java/com/aibrogame/orbita/AppUpdater.kt");
  const logic = read("android-app/app/src/main/java/com/aibrogame/orbita/UpdateLogic.kt");
  const activity = read("android-app/app/src/main/java/com/aibrogame/orbita/MainActivity.kt");
  const about = read("client/src/pages/About.tsx");

  it("is version 1.2.16-beta.2 / versionCode 19", () => {
    expect(gradle).toContain("versionCode = 19");
    expect(gradle).toContain('versionName = "1.2.16-beta.2"');
  });

  it("declares REQUEST_INSTALL_PACKAGES and a non-exported FileProvider", () => {
    expect(manifest).toContain("android.permission.REQUEST_INSTALL_PACKAGES");
    expect(manifest).toContain("androidx.core.content.FileProvider");
    expect(manifest).toContain("fileprovider");
    expect(manifest).toMatch(/FileProvider"[\s\S]*?android:exported="false"/);
    expect(read("android-app/app/src/main/res/xml/file_paths.xml")).toContain('path="updates/"');
  });

  it("keeps LAN bridge cleartext working", () => {
    const nsc = read("android-app/app/src/main/res/xml/network_security_config.xml");
    expect(nsc).toContain('cleartextTrafficPermitted="true"');
    expect(manifest).toContain('android:usesCleartextTraffic="true"');
  });

  it("checks the office manifest, compares versionCode and throttles to ~6 h", () => {
    expect(logic).toContain('MANIFEST_URL = "https://office.aibrogame.com/orbita-apk.json"');
    expect(logic).toContain("remoteVersionCode > installedVersionCode");
    expect(logic).toContain("6L * 60L * 60L * 1000L");
    expect(logic).toContain('"office.aibrogame.com", "github.com"');
    expect(activity).toContain("updater.onAppStart()");
  });

  it("verifies sha256 and opens the system installer (no silent install)", () => {
    expect(updater).toContain('MessageDigest.getInstance("SHA-256")');
    expect(updater).toContain("FileProvider.getUriForFile");
    expect(updater).toContain("Intent.ACTION_VIEW");
    expect(updater).toContain("Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES");
    expect(updater).toContain("canRequestPackageInstalls");
    expect(updater).not.toContain("PackageInstaller");
    expect(updater).toContain("Доступна версия ");
    expect(updater).toContain("Обновить?");
    expect(updater).toContain('"Позже"');
  });

  it("exposes a manual check on the About page inside the APK only", () => {
    expect(activity).toContain("fun checkForUpdates(lang: String?)");
    expect(about).toContain('data-testid="about-check-updates"');
    expect(about).toContain("nativeUpdater ?");
    expect(read("client/src/i18n/ru.ts")).toContain('checkUpdates: "Проверить обновления"');
    expect(read("client/src/i18n/en.ts")).toContain('checkUpdates: "Check for updates"');
  });
});
