# Орбита (Orbita) — Star Citizen MFD-компаньон

**Орбита** — веб- и Android-компаньон для Star Citizen: живой многофункциональный дисплей (MFD) корабля на телефоне или планшете рядом с ПК, плюс калькуляторы для добычи, переработки, торговли и сборок.

> **This is an unofficial Star Citizen fan project, not affiliated with Cloud Imperium Games.**
> Это неофициальный фанатский проект по Star Citizen, не связанный с Cloud Imperium Games.

## Возможности

### Живой кокпит SC 5.0 (вкладка «Полёт»)
- Подключение к официальному **Star Citizen 5.0 Game Telemetry API** через локальный ПК-мост по домашней сети (LAN).
- Телеметрия: модель и производитель корабля, щиты по 4 граням, корпус, SCM/NAV и скорость, квантовый режим, H₂/QT топливо, шасси, двери, замки, свет, VTOL, остаток ловушек Decoy/Noise, состояние питания узлов ON/OFF, сигнализаторы, HP/вода/еда пилота, aUEC, локация.
- Команды в игру через официальный `TriggerGameAction`: щиты вперёд/назад/влево/вправо/баланс, SCM/NAV, шасси, двери/рампы, замки, свет, запрос посадки ATC, VTOL, квант, питание узлов. Опасные команды (катапульта, самоуничтожение) — только с удержанием 1.5 с.
- Честно о данных: SC 5.0 API v1 **не** передаёт пипсы питания, IR/EM-сигнатуры, температуры узлов, данные скана камней и отстрел ловушек — приложение их не выдумывает.

### Авто-тема MFD по производителю
Стиль MFD автоматически подстраивается под производителя корабля из телеметрии: **Anvil, Drake, Aegis, Origin, RSI, Crusader, MISC/Mirai, Argo**. В демо-режиме корабль можно выбрать вручную в меню настроек (шестерёнка).

### Переключаемый MFD + тактильный пульт
- Зона приборов — переключаемые экраны MFD: `SELF STATUS` (щиты и броня), `POWER` (питание и системы), `FUEL & NAV` (топливо и статус), `COMMS` (Луна).
- Отдельный тактильный пульт с группами **Бой / Корабль / Системы / Луна**; авто-переключение Бой↔Корабль по SCM/NAV и выпущенному шасси.

### Майнинг и сальваж
- **Майнинг**: RS-сигнатуры и кластеры, калькулятор раскалывания, таймеры переработки, «куда сдать», плюс пульт: режим майнинга, модули 1–3, модификатор, сброс нестабильного груза (удержание 1.5 с).
- **Сальваж**: буфер SCU по кораблю (Vulture / Fortune / Reclaimer), «куда сдать», плюс пульт официальных команд сальважа: режим сальважа, модификаторы левый/правый/структурный, свести/развести лучи, ось разнесения, режим и сброс подвеса.

## ПК-мост для Windows (LAN)

### Готовый exe (рекомендуется)

Скачайте **последнюю версию** со страницы релиза: [последний релиз Orbita](https://github.com/iBroGame/Orbita-sc/releases/latest) (файлы `orbita-bridge.exe` и APK для телефона). Мост дальше обновляется сам. Прямая ссылка: https://office.aibrogame.com/orbita-bridge.exe

1. В Star Citizen включите **Game Telemetry** и **Game Telemetry Actions** (Options → Comms, FOIP & Head Tracking).
2. Запустите `orbita-bridge.exe`. Если Windows SmartScreen покажет «Неизвестный издатель» / «Windows защитила ваш компьютер», это нормально: exe не подписан. Нажмите **«Подробнее» → «Выполнить в любом случае»**.
3. Мост запустится в трее и покажет окно с QR-кодом и PIN (порт 2943). Если QR не виден, кликните левой кнопкой по иконке в трее.
4. В приложении «Орбита» отсканируйте QR-код или введите PIN — телефон и ПК свяжутся (оба устройства в одной домашней сети).
5. Мост обновляется сам: при запуске проверяет версию и подтягивает свежую.

SHA-256 `orbita-bridge.exe`: `ea55222f720b47adabcb448f436c2cec3bd1169a54b8f696cd5ed953625f3ee8`

### Из исходников (Node.js)

Папка `bridge/orbita-bridge` (подробно — `bridge/orbita-bridge/README_RU.txt`):

1. В Star Citizen включите **Game Telemetry** и **Game Telemetry Actions** (Options → Comms, FOIP & Head Tracking).
2. Запустите `START_ORBITA_BRIDGE.bat` (нужен Node.js 20+; для проверки без игры — `START_ORBITA_DEMO.bat`). Разрешите Node.js в брандмауэре для частной сети.
3. Отсканируйте QR-код из консоли камерой телефона — «Орбита» откроется и подключится к кораблю. Либо откройте настройки (шестерёнка) → «Мост 5.0» и введите адрес ПК и PIN.

Мост работает только в локальной сети и пропускает команды только из белого списка официальных action ID.

## iPhone / iPad (iOS)

Аккаунт App Store не нужен. «Орбита» ставится на экран «Домой» как полноэкранное приложение (PWA):

1. Запустите ПК-мост `START_ORBITA_BRIDGE.bat` (или `START_ORBITA_DEMO.bat` для проверки без игры).
2. Отсканируйте QR-код из консоли камерой iPhone или iPad — «Орбита» откроется в Safari и подключится к мосту.
3. Нажмите «Поделиться» → «На экран „Домой“». Запускайте с иконки Orbita: интерфейс открывается на весь экран, без панелей Safari, с отступами под Dynamic Island / вырез и полосу Home Indicator. Можно также открыть https://office.aibrogame.com/orbita/ и добавить её на экран «Домой» так же.

Экран не гаснет там, где Safari поддерживает Screen Wake Lock (iOS/iPadOS 16.4+ по HTTPS). Мост в локальной сети работает по обычному HTTP, поэтому на iPhone в этом режиме блокировку сна Safari может не дать — при необходимости отключите автоблокировку в настройках iOS.

## Поддержать

Orbita полностью бесплатна: все функции открыты всем. Поддержать разработку можно добровольным донатом на Boosty: [boosty.to/ibrogame](https://boosty.to/ibrogame). Это благодарность сообщества, а не оплата доступа; платных ограничений нет.

## Android APK

Готовый APK публикуется в релизах. Для сборки из исходников:

```bash
npm install
npm run build
./build-apk.sh 1.2.15.1    # нужен JDK 17 и Android SDK 34; ключ подписи задаётся вне репозитория
```

Подпись берётся из файла вне репозитория (`<path-to-keystore.env>` по умолчанию, см. `android-app/app/build.gradle.kts`). Никогда не коммитьте keystore и пароли.

**Обновление внутри приложения (с 1.2.15).** APK при запуске (не чаще раза в ~6 часов) проверяет https://office.aibrogame.com/orbita-apk.json и, если вышла новая версия, спрашивает «Доступна версия X. Обновить?». По кнопке «Обновить» приложение скачивает APK, сверяет SHA-256 и открывает системный установщик Android — установку всегда подтверждает пользователь. Проверить вручную: «О приложении» → «Проверить обновления». Версию 1.2.14 и старше нужно один раз обновить вручную, скачав APK из [последнего релиза](https://github.com/iBroGame/Orbita-sc/releases/latest).

## Разработка

Node.js 22+.

```bash
npm install
npm run dev          # API + сервер
npm run dev:client   # Vite dev-сервер
npm test             # vitest
npx tsc --noEmit     # проверка типов
npm run build        # dist/client + dist/server.cjs
```

Структура: `client/` — React-интерфейс, `shared/` — общая логика (телеметрия, MFD, темы брендов, майнинг, сальваж), `server/` — Express API, `bridge/` — ПК-мост SC 5.0, `android-app/` — Android-обёртка, `data/` — наборы данных калькуляторов.

---

## English

**Orbita** is a web and Android companion for Star Citizen: a live ship MFD on a phone or tablet next to your PC, plus mining, refining, trade and ship-fit calculators.

- Live cockpit over the official **Star Citizen 5.0 Game Telemetry API** via a local Windows LAN bridge, with official `TriggerGameAction` controls (hazard actions require a 1.5 s hold).
- MFD theme auto-adapts to the ship manufacturer: Anvil, Drake, Aegis, Origin, RSI, Crusader, MISC/Mirai, Argo.
- Switchable MFD screens (Self Status, Power, Fuel & Nav, Comms) separated from a tactile control deck (Combat / Ship / Systems / Luna).
- Mining and Salvage tabs include calculator tools and tactile decks wired to official SC 5.0 actions.
- Data honesty: the SC 5.0 API v1 does not expose power pips, IR/EM signatures, component temperatures or rock scan data, and Orbita does not fake them.

Run locally: `npm install && npm test && npm run build && npm start`, then open http://127.0.0.1:8080.

## Windows PC bridge (exe)

Download the **latest version** from the release page: [latest Orbita release](https://github.com/iBroGame/Orbita-sc/releases/latest) (`orbita-bridge.exe` and the phone APK). The bridge then updates itself. Direct link: https://office.aibrogame.com/orbita-bridge.exe

1. In Star Citizen, enable **Game Telemetry** and **Game Telemetry Actions** (Options → Comms, FOIP & Head Tracking).
2. Run `orbita-bridge.exe`. If Windows SmartScreen shows "Unknown publisher" / "Windows protected your PC", this is expected (the exe is unsigned): click **"More info" → "Run anyway"**.
3. The bridge starts in the tray and shows a window with a QR code and a PIN (port 2943). Left-click the tray icon to show the QR code again.
4. In the Orbita app, scan the QR code or enter the PIN to pair the phone with the PC (both on the same home network).
5. The bridge updates itself: on launch it checks the version and downloads the latest one.

**In-app updates (since 1.2.15).** On launch (at most once per ~6 hours) the APK checks https://office.aibrogame.com/orbita-apk.json and, if a newer version exists, asks "Version X is available. Update?". "Update" downloads the APK, verifies its SHA-256 and opens the Android system installer — the user always confirms the installation. Manual check: About → "Check for updates". Version 1.2.14 and older must be updated once manually by downloading the APK from the [latest release](https://github.com/iBroGame/Orbita-sc/releases/latest).

## iPhone / iPad (iOS)

No App Store needed: start the PC bridge, scan the QR with the iPhone Camera, tap Share → Add to Home Screen for full-screen MFD mode. The layout respects the Dynamic Island / notch and the Home Indicator. The same works from https://office.aibrogame.com/orbita/.

## Support

Orbita is completely free and every feature is open to everyone. If you want to support development, voluntary community donations are welcome on Boosty: [boosty.to/ibrogame](https://boosty.to/ibrogame). Donations are a thank-you, not a payment for access; nothing is paywalled.

## License

MIT — see [LICENSE](LICENSE).

**Disclaimer:** This is an unofficial Star Citizen fan project, not affiliated with Cloud Imperium Games. Star Citizen®, Roberts Space Industries® and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC / Cloud Imperium Rights Ltd.
