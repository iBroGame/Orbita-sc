# Сборка «Орбиты» с нуля / Building Orbita from scratch

Пошаговая инструкция, чтобы любой человек мог сам собрать веб-версию, Android APK и ПК-мост из исходников этого репозитория и проверить официальные файлы. [English version below](#english).

Что можно собрать:

| Результат | Где собирается | Что нужно |
|---|---|---|
| Веб-версия (`dist/client` + `dist/server.cjs`) | Windows, Linux, macOS | Node.js 22 |
| APK debug | Windows, Linux, macOS | Node.js 22, JDK 17, Android SDK 34, Gradle 8.7 |
| APK release, подписанный своим ключом | то же | то же + свой keystore |
| ПК-мост из исходников (`node server.mjs`) | Windows (для игры), Linux/macOS (демо) | Node.js 20+ |
| `orbita-bridge.exe` (один файл, трей, самообновление) | Windows или Linux (кросс-сборка) | Node.js 22, Go 1.27, esbuild, postject, node.exe 22.24.0 для Windows |

## 1. Версии инструментов, которыми собраны официальные файлы

| Инструмент | Версия | Для чего |
|---|---|---|
| Node.js | 22.x (на машине сборки v22.24.0) | веб-версия, APK, скрипт сборки exe |
| npm | идёт с Node.js | зависимости по `package-lock.json` |
| JDK | 17 (Temurin 17.0.21) | Android-сборка |
| Android SDK Platform | 34 (`compileSdk = 34`, `targetSdk = 34`, `minSdk = 24`) | APK |
| Android SDK Build-Tools | 34.0.0 (`apksigner`, `zipalign`) | APK |
| Gradle | 8.7 (wrapper в репозитории нет) | APK |
| Android Gradle Plugin | 8.5.2 | APK |
| Kotlin | 1.9.24 | APK |
| Go | 1.27.3 (`go 1.27.3` в `tray/go.mod`) | трей моста |
| Node.js для Windows x64 | 22.24.0 (`node-v22.24.0-win-x64.zip`, SHA-256 `4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366`) | основа `orbita-bridge.exe` |
| esbuild | 0.28.2 | упаковка кода моста |
| postject | 1.0.0-alpha.6 | вставка кода в node.exe |
| Python | не нужен для сборки приложения, APK и моста (только вспомогательные скрипты данных в `scripts/`) | — |

## 2. Подготовка чистой машины

### Windows 10/11

Установите через [winget](https://learn.microsoft.com/windows/package-manager/winget/) в PowerShell (или скачайте установщики с официальных сайтов):

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.22 -e
winget install --id EclipseAdoptium.Temurin.17.JDK -e
winget install --id Google.AndroidStudio -e     # или только command-line tools: winget install --id Google.AndroidSDK.CommandLineTools -e
winget install --id Gradle.Gradle -e             # нужна версия 8.7; если winget даёт другую, скачайте 8.7 с https://gradle.org/releases/
winget install --id GoLang.Go -e                 # только для сборки exe моста
```

Скрипты `build-apk.sh` рассчитаны на bash: запускайте их из **Git Bash** (ставится вместе с Git).

Android SDK: в Android Studio откройте *SDK Manager* и установите **Android SDK Platform 34** и **Android SDK Build-Tools 34.0.0**. SDK обычно лежит в `%LOCALAPPDATA%\Android\Sdk`. Задайте переменные (PowerShell, для текущего пользователя):

```powershell
[Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Eclipse Adoptium\jdk-17*", "User")   # укажите точную папку JDK
[Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
```

Примите лицензии SDK: `sdkmanager --licenses` (из `cmdline-tools`).

### Linux (Ubuntu/Debian)

```bash
sudo apt update
sudo apt install -y git curl unzip zip
# Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
# JDK 17
sudo apt install -y openjdk-17-jdk
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
# Gradle 8.7
curl -LO https://services.gradle.org/distributions/gradle-8.7-bin.zip
sudo unzip -q gradle-8.7-bin.zip -d /opt && export PATH=/opt/gradle-8.7/bin:$PATH
# Android command-line tools
mkdir -p "$HOME/Android/Sdk/cmdline-tools" && cd "$HOME/Android/Sdk/cmdline-tools"
curl -LO https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
unzip -q commandlinetools-linux-*_latest.zip && mv cmdline-tools latest
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
yes | sdkmanager --licenses
sdkmanager "platforms;android-34" "build-tools;34.0.0" "platform-tools"
# Go 1.27 (только для exe моста) — архив с https://go.dev/dl/
```

Проверка:

```bash
node --version      # v22.x
java -version       # 17
gradle --version    # 8.7
go version          # go1.27.x (для exe)
```

### Исходники

```bash
git clone https://github.com/iBroGame/Orbita-sc.git
cd Orbita-sc
git checkout main
npm ci
```

## 3. Веб-версия

```bash
npm ci
(cd bridge/orbita-bridge && npm ci)   # зависимости моста нужны тестам
npm test               # тесты (vitest): 31 файл, 211 тестов
npm run build          # dist/client (интерфейс) + dist/server.cjs (сервер)
npm start              # http://127.0.0.1:8080
```

Статические файлы `dist/client` можно положить на любой веб-сервер (пути относительные, `base: "./"`), но калькуляторы, которые обращаются к `/api/...`, требуют сервер `dist/server.cjs`. Живая веб-версия: https://office.aibrogame.com/orbita/.

Запуск для разработки: `npm run dev` (API) и `npm run dev:client` (Vite, http://127.0.0.1:5173).

## 4. Android APK

Интерфейс APK — это собранная веб-версия, скопированная в `android-app/app/src/main/assets/web/`. Скрипт `build-apk.sh` делает это сам. Пути к JDK и SDK берутся из `JAVA_HOME` и `ANDROID_HOME` (или `ANDROID_SDK_ROOT`); Gradle 8.7 должен быть в `PATH`.

### 4.1 Debug APK

```bash
BUILD_TYPE=debug ./build-apk.sh 1.2.15
# результат: releases/orbita-v1.2.15-debug.apk
```

Вручную, без скрипта:

```bash
npm run build
mkdir -p android-app/app/src/main/assets/web
rm -rf android-app/app/src/main/assets/web/*
cp -r dist/client/* android-app/app/src/main/assets/web/
cd android-app
gradle assembleDebug --no-daemon
# результат: app/build/outputs/apk/debug/app-debug.apk
```

Debug APK подписан автоматически созданным отладочным ключом вашего компьютера (`~/.android/debug.keystore`). Он ставится на телефон с включённой отладкой/установкой из неизвестных источников, но **не** встанет поверх официального APK: подписи разные, Android потребует сначала удалить установленную «Орбиту».

### 4.2 Release APK со своим ключом

Создайте свой ключ (один раз) и храните его и пароли в надёжном месте. Потеряете ключ — не сможете выпускать обновления поверх своей же сборки.

```bash
keytool -genkeypair -v -keystore my-orbita-release.jks -alias orbita \
  -keyalg RSA -keysize 2048 -validity 10000
```

Создайте файл `android-app/keystore.properties` (он в `.gitignore`, не коммитьте его):

```properties
storeFile=/полный/путь/my-orbita-release.jks
storePassword=<пароль хранилища>
keyAlias=orbita
keyPassword=<пароль ключа>
```

Вместо файла можно указать путь к нему в `ORBITA_KEYSTORE_PROPS` или задать `ORBITA_STORE_FILE`, `ORBITA_STORE_PASSWORD`, `ORBITA_KEY_ALIAS`, `ORBITA_KEY_PASSWORD`. Порядок поиска описан в [`android-app/app/build.gradle.kts`](android-app/app/build.gradle.kts).

```bash
./build-apk.sh 1.2.15
# результат: releases/orbita-v1.2.15.apk, подписанный вашим ключом
```

Если ключ не задан, release APK собирается **неподписанным**, и скрипт сохраняет его как `releases/orbita-v<версия>-unsigned.apk`. Подписать можно и потом:

```bash
zipalign -p 4 app-release-unsigned.apk aligned.apk
apksigner sign --ks my-orbita-release.jks --ks-key-alias orbita --out my-orbita.apk aligned.apk
apksigner verify --print-certs my-orbita.apk
```

Официальный ключ подписи проекта в репозитории отсутствует и не публикуется. APK, подписанный другим ключом, — это ваша собственная сборка; она не обновит официальную установку поверх.

## 5. ПК-мост

### 5.1 Из исходников (без exe)

```bash
cd bridge/orbita-bridge
npm ci
node server.mjs          # рабочий режим: подключается к Star Citizen на 127.0.0.1:2942
node server.mjs --demo   # демо-симулятор без игры
```

Файлы `START_ORBITA_BRIDGE.bat` / `START_ORBITA_DEMO.bat` в этой папке запускают `OrbitaBridge.exe` из старой поставки моста; для запуска из исходников используйте команды выше. Откройте `http://127.0.0.1:2943/connect` на ПК, чтобы увидеть QR-код и PIN. В этом режиме нет трея, одиночных нажатий клавиш (их выполняет трей) и самообновления.

### 5.2 `orbita-bridge.exe`

Нужны Node.js 22, Go и Windows-версия node.exe 22.24.0.

Linux:

```bash
cd Orbita-sc
mkdir -p build-bridge && cd build-bridge
npm install --no-save esbuild@0.28.2 postject@1.0.0-alpha.6
curl -LO https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip
echo "4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366  node-v22.24.0-win-x64.zip" | sha256sum -c
unzip -q node-v22.24.0-win-x64.zip
cd ..
node bridge/orbita-bridge/sea/build-sea.mjs
# результат: build-bridge/orbita-bridge.exe и build-bridge/orbita-bridge.json
```

Windows (PowerShell; Go должен быть в PATH):

```powershell
cd Orbita-sc
mkdir build-bridge | Out-Null
cd build-bridge
npm install --no-save esbuild@0.28.2 postject@1.0.0-alpha.6
curl.exe -LO https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip
(Get-FileHash node-v22.24.0-win-x64.zip -Algorithm SHA256).Hash   # сравните с 4263B6F7...E3366
Expand-Archive node-v22.24.0-win-x64.zip -DestinationPath .
cd ..
node bridge\orbita-bridge\sea\build-sea.mjs
```

Что делает скрипт ([исходник](bridge/orbita-bridge/sea/build-sea.mjs)):
1. собирает трей: `go build -ldflags "-H windowsgui -s -w"` для `windows/amd64` → `tray/OrbitaBridge.exe`;
2. упаковывает `sea-entry.mjs` и зависимости моста через esbuild в один CommonJS-файл;
3. создаёт SEA-блок (`node --experimental-sea-config`) с кодом, `public/`, `proto/` и треем;
4. копирует Windows `node.exe` и вставляет блок через postject;
5. переключает exe в режим GUI (без окна консоли) и печатает SHA-256.

Переменные: `ORBITA_SEA_DIR` (папка сборки, по умолчанию `build-bridge/`), `ORBITA_NODE_WIN_EXE` (путь к Windows `node.exe`), `ESBUILD_BIN`, `POSTJECT_BIN`.

Интерфейс внутри exe — `bridge/orbita-bridge/public/`. Если вы меняли интерфейс, сначала соберите его (`npm run build`) и скопируйте `dist/client/*` в `bridge/orbita-bridge/public/`.

## 6. Проверка официальных файлов

| Файл | Версия | SHA-256 |
|---|---|---|
| `orbita-bridge.exe` | мост 1.2.14 (релиз v1.2.15) | `d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4` |
| `orbita-v1.2.15.apk` | приложение 1.2.15 | `9366b67643900237a8cfbbbde9878844a2088fa5e3e49fcc71ad12a240e67dc0` |

Скачать: [последний релиз](https://github.com/iBroGame/Orbita-sc/releases/latest), APK также https://office.aibrogame.com/orbita.apk, мост https://office.aibrogame.com/orbita-bridge.exe.

```powershell
# Windows
Get-FileHash .\orbita-bridge.exe -Algorithm SHA256
Get-FileHash .\orbita-v1.2.15.apk -Algorithm SHA256
```

```bash
# Linux / macOS
sha256sum orbita-bridge.exe orbita-v1.2.15.apk
```

Подпись APK: `apksigner verify --print-certs orbita-v1.2.15.apk` показывает сертификат, которым подписан файл. Обновление официального APK всегда подписано тем же сертификатом.

## 7. Сравнение своей сборки с официальной

- **APK.** Побайтового совпадения не будет: официальный APK подписан ключом проекта, ваша release-сборка — вашим ключом, debug — отладочным. Сравнивайте содержимое без подписи:

```bash
mkdir -p cmp/official cmp/mine
unzip -q orbita-v1.2.15.apk -d cmp/official
unzip -q releases/orbita-v1.2.15.apk -d cmp/mine
rm -rf cmp/official/META-INF cmp/mine/META-INF
diff -r cmp/official cmp/mine && echo "содержимое совпадает"
```

  Небольшие отличия возможны из-за других версий инструментов сборки. Главное — `assets/web/` (интерфейс) и `classes*.dex` (код).
- **`orbita-bridge.exe`.** Побайтовое совпадение не гарантируется: exe содержит собранный код и зависит от версий Node.js, Go, esbuild и порядка файлов. Сравните версию (`/health` на `127.0.0.1:2943` показывает `version`), поведение и исходники, из которых собран файл. Размер официального exe — около 99 МБ, потому что внутри весь Node.js.
- **Веб-версия.** `npm run build` из того же коммита с теми же версиями Node.js даёт те же файлы `dist/client`; их можно сравнить с файлами, которые отдаёт https://office.aibrogame.com/orbita/.

## 8. Что лежит в репозитории

- `client/`, `shared/`, `data/` — интерфейс и логика;
- `server/` — сервер веб-версии;
- `android-app/` — Android-проект (без Gradle wrapper; используется Gradle 8.7);
- `bridge/orbita-bridge/` — мост, `proto/` (описание официального API), `public/` (интерфейс внутри моста), `tray/` (исходники трея на Go), `sea/build-sea.mjs` (сборка exe);
- `build-apk.sh` — сборка APK;
- `docs/ARCHITECTURE.md` — архитектура и потоки данных.

Ключи подписи, пароли и keystore в репозиторий не входят.

---

# English

Step-by-step guide to build the web version, the Android APK and the PC bridge from this repository and to verify the official files.

## 1. Toolchain used for the official files

| Tool | Version | Used for |
|---|---|---|
| Node.js | 22.x (v22.24.0 on the build machine) | web, APK, exe build script |
| JDK | 17 (Temurin 17.0.21) | Android |
| Android SDK Platform / Build-Tools | 34 / 34.0.0 | APK |
| Gradle | 8.7 (no wrapper in the repo) | APK |
| Android Gradle Plugin / Kotlin | 8.5.2 / 1.9.24 | APK |
| Go | 1.27.3 | bridge tray |
| Node.js Windows x64 | 22.24.0 (zip SHA-256 `4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366`) | base of `orbita-bridge.exe` |
| esbuild / postject | 0.28.2 / 1.0.0-alpha.6 | exe build |
| Python | not needed for the app, APK or bridge | — |

## 2. Clean machine setup

**Windows 10/11:** install Git (use Git Bash for `build-apk.sh`), Node.js 22, Temurin JDK 17, Android Studio or the Android command-line tools, Gradle 8.7, and Go 1.27 (only for the exe). In Android Studio SDK Manager install Android SDK Platform 34 and Build-Tools 34.0.0. Set `JAVA_HOME` to the JDK 17 folder and `ANDROID_HOME` to `%LOCALAPPDATA%\Android\Sdk`, and accept licenses with `sdkmanager --licenses`. The winget ids are listed in the Russian section.

**Linux (Ubuntu/Debian):** install git, curl, unzip, Node.js 22, `openjdk-17-jdk`, Gradle 8.7 from https://gradle.org/releases/, and the Android command-line tools; then `sdkmanager "platforms;android-34" "build-tools;34.0.0" "platform-tools"`. Install Go 1.27 from https://go.dev/dl/ for the exe.

```bash
git clone https://github.com/iBroGame/Orbita-sc.git
cd Orbita-sc
npm ci
```

## 3. Web version

```bash
npm ci
(cd bridge/orbita-bridge && npm ci)   # bridge dependencies are needed by the tests
npm test           # vitest: 31 files, 211 tests
npm run build      # dist/client + dist/server.cjs
npm start          # http://127.0.0.1:8080
```

`dist/client` is static (relative paths), but calculators that call `/api/...` need `dist/server.cjs`.

## 4. Android APK

`build-apk.sh` builds the web UI and copies it into `android-app/app/src/main/assets/web/`. It reads `JAVA_HOME` and `ANDROID_HOME`/`ANDROID_SDK_ROOT`; Gradle 8.7 must be on `PATH`.

**Debug:**

```bash
BUILD_TYPE=debug ./build-apk.sh 1.2.15     # releases/orbita-v1.2.15-debug.apk
```

The debug APK is signed with your machine's debug key and cannot update an installed official Orbita (different signature).

**Release signed with your own key:**

```bash
keytool -genkeypair -v -keystore my-orbita-release.jks -alias orbita -keyalg RSA -keysize 2048 -validity 10000
```

Create `android-app/keystore.properties` (git-ignored, never commit it):

```properties
storeFile=/full/path/my-orbita-release.jks
storePassword=<store password>
keyAlias=orbita
keyPassword=<key password>
```

Or set `ORBITA_KEYSTORE_PROPS`, or `ORBITA_STORE_FILE`, `ORBITA_STORE_PASSWORD`, `ORBITA_KEY_ALIAS`, `ORBITA_KEY_PASSWORD`. Then:

```bash
./build-apk.sh 1.2.15     # releases/orbita-v1.2.15.apk
```

Without a key the release APK is unsigned and saved as `releases/orbita-v<version>-unsigned.apk`; sign it with `zipalign` + `apksigner sign`. The project's official signing key is not in the repository and is not published. Keep your own key safe: without it you cannot update your own builds.

## 5. PC bridge

From source:

```bash
cd bridge/orbita-bridge
npm ci
node server.mjs          # live
node server.mjs --demo   # demo without the game
```

No tray, no single key presses and no self-update in this mode. Open `http://127.0.0.1:2943/connect` for the QR code and PIN.

`orbita-bridge.exe` (Linux or Windows, Go on PATH):

```bash
mkdir -p build-bridge && cd build-bridge
npm install --no-save esbuild@0.28.2 postject@1.0.0-alpha.6
curl -LO https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip
echo "4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366  node-v22.24.0-win-x64.zip" | sha256sum -c
unzip -q node-v22.24.0-win-x64.zip
cd ..
node bridge/orbita-bridge/sea/build-sea.mjs    # build-bridge/orbita-bridge.exe
```

The script builds the Go tray for windows/amd64, bundles the bridge with esbuild, creates the SEA blob with `public/`, `proto/` and the tray, injects it into the Windows `node.exe` with postject and marks the exe as a GUI program. Variables: `ORBITA_SEA_DIR`, `ORBITA_NODE_WIN_EXE`, `ESBUILD_BIN`, `POSTJECT_BIN`. The UI inside the exe is `bridge/orbita-bridge/public/`.

## 6. Verify the official files

| File | Version | SHA-256 |
|---|---|---|
| `orbita-bridge.exe` | bridge 1.2.14 (release v1.2.15) | `d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4` |
| `orbita-v1.2.15.apk` | app 1.2.15 | `9366b67643900237a8cfbbbde9878844a2088fa5e3e49fcc71ad12a240e67dc0` |

Windows: `Get-FileHash .\orbita-bridge.exe -Algorithm SHA256`. Linux/macOS: `sha256sum orbita-bridge.exe`. APK signature: `apksigner verify --print-certs orbita-v1.2.15.apk`.

## 7. Compare your build with the official one

- **APK:** bytes will differ because of the signing key. Compare contents without `META-INF/`: unzip both APKs and run `diff -r`. Small differences are possible with different tool versions.
- **`orbita-bridge.exe`:** byte-identical output is not guaranteed (bundled code depends on Node.js, Go and esbuild versions). Compare the version reported by `/health`, behavior and source.
- **Web:** a build from the same commit with the same Node.js version produces the same `dist/client` files, which can be compared with https://office.aibrogame.com/orbita/.

Signing keys, passwords and keystores are not part of the repository.
