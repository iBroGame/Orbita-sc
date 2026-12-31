# Архитектура и потоки данных «Орбиты»

Документ описывает, из чего состоит «Орбита», что и откуда читает, какие порты и адреса использует и что куда передаётся. Все утверждения можно проверить по исходникам в этом репозитории (ссылки на файлы даны в тексте). Версии: приложение 1.2.15, ПК-мост 1.2.14.

## 1. Состав

| Часть | Что это | Где в репозитории |
|---|---|---|
| Веб-интерфейс | React-приложение (MFD, пульты, калькуляторы). Работает в браузере, внутри APK и раздаётся мостом. | `client/`, `shared/`, `data/` |
| Сервер веб-версии | Express: отдаёт собранный интерфейс и API калькуляторов (`/api/...`). Нужен только для веб-версии на сервере. | `server/` |
| Android APK | Нативная обёртка (WebView) вокруг того же интерфейса + проверка обновлений APK. | `android-app/` |
| ПК-мост | Программа для Windows: читает Game Telemetry Star Citizen и отдаёт её телефону по домашней сети; передаёт команды обратно в игру. | `bridge/orbita-bridge/` |
| Трей моста | Часть exe на Go: иконка в трее, окно с QR-кодом, автозапуск, одиночные нажатия клавиш. | `bridge/orbita-bridge/tray/` |

Готовый `orbita-bridge.exe` — это Node.js 22.24.0 для Windows, внутрь которого упакованы (Node Single Executable Application): код моста, `proto/`, собранный веб-интерфейс `public/` и трей `tray/OrbitaBridge.exe`. Сборка: [`bridge/orbita-bridge/sea/build-sea.mjs`](../bridge/orbita-bridge/sea/build-sea.mjs).

## 2. Схема потока данных

```
 Star Citizen (ПК)
   │  gRPC, только 127.0.0.1:2942, пароль телеметрии (passphrase)
   ▼
 orbita-bridge.exe (ПК)
   ├─ HTTP + WebSocket :2943 (все интерфейсы ПК) ──► телефон / планшет в той же домашней сети (нужен PIN)
   ├─ трей: 127.0.0.1:2944 ◄── нажатие клавиши (SendInput) ──► окно Star Citizen, только если оно активно
   └─ HTTPS ──► office.aibrogame.com/orbita-bridge.json  (только проверка обновления моста)

 APK «Орбита» (телефон)
   ├─ WebSocket ──► ПК-мост :2943 (домашняя сеть)
   └─ HTTPS ──► office.aibrogame.com/orbita-apk.json  (только проверка обновления APK)
   └─ HTTPS ──► api.uexcorp.space  (только цены товаров для «куда сдать», по запросу пользователя)
```

## 3. Что мост читает на ПК

- **Game Telemetry Star Citizen 5.0** — официальный gRPC-сервис игры на `127.0.0.1:2942`: поток состояния (`TelemetryStream`), список доступных действий (`ListTriggerableActions`), запуск действия (`TriggerGameAction`). См. [`grpc-client.mjs`](../bridge/orbita-bridge/grpc-client.mjs) и [`proto/`](../bridge/orbita-bridge/proto/sc/game/telemetry/v1/api.proto).
- **Пароль телеметрии (passphrase)** — мост ищет его сам, по порядку: параметр `--passphrase`, переменная `SC_TELEMETRY_PASSPHRASE`, `bridge.config.json` рядом с мостом, `user.cfg` игры, `USER/Client/<id>/Profiles/default/attributes.xml` игры. Пароль используется только в запросах к игре на `127.0.0.1:2942`; в журнал пишется только источник, не сам пароль; телефону он не отправляется. См. [`passphrase.mjs`](../bridge/orbita-bridge/passphrase.mjs).
- **`actionmaps.xml`** игрока — только чтобы узнать, какая клавиша назначена на действие, для одиночных нажатий клавиш. См. [`tray/keys_windows.go`](../bridge/orbita-bridge/tray/keys_windows.go).
- Мост **не** читает `Game.log`, **не** читает и не изменяет память процесса игры и **не** изменяет файлы игры. Чтобы узнать, активно ли окно Star Citizen, трей запрашивает только имя исполняемого файла активного окна (`PROCESS_QUERY_LIMITED_INFORMATION`).

## 4. Порты и адреса

| Порт / адрес | Кто | Назначение | Доступ |
|---|---|---|---|
| `127.0.0.1:2942` TCP | Star Citizen | Официальный Game Telemetry API | только этот ПК |
| `2943` TCP (по умолчанию, меняется `--port`) | мост | HTTP: веб-интерфейс «Орбиты», `/health`; WebSocket `/ws?token=<PIN>` | слушает `0.0.0.0` — все интерфейсы ПК; фильтра по адресу клиента нет |
| `2943` `/connect`, `/api/tray/status`, `/api/tray/qr.png` | мост | страница с QR-кодом и PIN, статус для трея | только с самого ПК (localhost), иначе 403 |
| `2943` `/api/tray/shutdown` | мост | остановка по команде трея | только localhost + случайный токен запуска |
| `127.0.0.1:2944` (порт моста + 1) | трей | `POST /press` — одно нажатие клавиши по команде моста | только localhost + токен запуска |
| `https://office.aibrogame.com/orbita-bridge.json` | мост (exe) | манифест обновления моста | исходящий HTTPS |
| `https://office.aibrogame.com/orbita-apk.json` | APK | манифест обновления приложения | исходящий HTTPS |
| `https://api.uexcorp.space/2.0/commodities_prices?id_commodity=<id>` | интерфейс | цены продажи товара («куда сдать») | исходящий HTTPS, только номер товара |
| `8080` TCP | сервер веб-версии | интерфейс и `/api/...` калькуляторов | сервер размещения |

**Про «только LAN».** Мост рассчитан на домашнюю сеть, но код не ограничивает подключения локальными адресами: порт 2943 открыт на всех интерфейсах. Защита — PIN и брандмауэр Windows (разрешайте мост только для частной сети). Не пробрасывайте порт 2943 на роутере. Соединение телефона с мостом — обычные HTTP/WebSocket без шифрования.

## 5. Подключение телефона (PIN)

1. При первом запуске мост создаёт PIN из 6 шестнадцатеричных символов (3 случайных байта) и сохраняет его в `%LOCALAPPDATA%\OrbitaBridge\pin.txt`. PIN не меняется после перезапуска; `--reset-pin` создаёт новый, `--pin` задаёт свой.
2. Окно моста показывает QR-код со ссылкой `http://<IP ПК>:2943/?token=<PIN>` и сам PIN.
3. Приложение открывает WebSocket `/ws?token=<PIN>`. Если PIN не совпадает, мост отвечает 401 и закрывает соединение. Сравнение PIN — постоянного времени (`crypto.timingSafeEqual`).
4. Ограничения числа неверных попыток в коде нет.

## 6. Команды в игру

- **Официальный API.** Приложение отправляет `{"type":"TriggerGameAction","action":"..."}`. Мост пропускает только действия из белого списка официальных action ID (плюс действия, которые сама игра сообщила через `ListTriggerableActions`) и вызывает `TriggerGameAction`. См. [`telemetry-normalizer.mjs`](../bridge/orbita-bridge/telemetry-normalizer.mjs).
- **Одиночные нажатия клавиш** (для действий, которых нет в API, например распределение энергии и ловушки): приложение отправляет `{"type":"PressKey","command":"..."}`. Разрешены только 10 команд: `power_weapons`, `power_engines`, `power_shields`, `power_reset`, `power_weapons_dec`, `power_engines_dec`, `power_shields_dec`, `cm_decoy`, `cm_noise`, `repair_all`. Мост передаёт команду трею на `127.0.0.1:2944`, трей находит клавишу в `actionmaps.xml` и отправляет одно нажатие через `SendInput`, только если активное окно — `StarCitizen.exe`.
- Одно нажатие пользователя — одна команда или одно нажатие клавиши. Мост не отправляет команды по таймеру или в цикле. Лимит: не больше 8 команд в секунду от одного подключения; между нажатиями клавиш не меньше 200 мс.
- Кнопка квантового прыжка отправляет две команды API подряд (выбор режима QT, затем прыжок) — обе по одному нажатию пользователя.

## 7. Обновления

### Мост: `https://office.aibrogame.com/orbita-bridge.json`

Проверяется через 4 секунды после запуска exe и далее каждые 6 часов. Отключается переменной `ORBITA_NO_UPDATE=1`. Поля:

```json
{
  "version": "1.2.14",
  "url": "https://office.aibrogame.com/orbita-bridge.exe",
  "sha256": "d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4"
}
```

Если `version` новее установленной, мост скачивает `url`, считает SHA-256 и заменяет себя только при совпадении с `sha256` и если файл похож на exe (начинается с `MZ`, больше 1 МБ). Манифест и файл принимаются только по https с `office.aibrogame.com`. См. [`sea-entry.mjs`](../bridge/orbita-bridge/sea-entry.mjs).

### APK: `https://office.aibrogame.com/orbita-apk.json`

Проверяется при запуске, не чаще раза в ~6 часов, и вручную кнопкой «Проверить обновления». Поля:

```json
{
  "version": "1.2.15",
  "versionCode": 17,
  "url": "https://office.aibrogame.com/orbita-v1.2.15.apk",
  "sha256": "9366b67643900237a8cfbbbde9878844a2088fa5e3e49fcc71ad12a240e67dc0",
  "notes_ru": "...",
  "notes_en": "..."
}
```

Если `versionCode` больше установленного, приложение спрашивает «Обновить?». После согласия скачивает APK, сверяет SHA-256 и имя пакета и открывает системный установщик Android. Тихой установки нет. Разрешены только https-адреса на `office.aibrogame.com` и `github.com` (и перенаправления GitHub на `githubusercontent.com`). См. [`AppUpdater.kt`](../android-app/app/src/main/java/com/aibrogame/orbita/AppUpdater.kt), [`UpdateLogic.kt`](../android-app/app/src/main/java/com/aibrogame/orbita/UpdateLogic.kt).

## 8. Что хранится на устройствах

- ПК: `%LOCALAPPDATA%\OrbitaBridge\` — `pin.txt`, `bridge.log`, распакованные `assets-<версия>` и `tray-<версия>`, `updated.json`. Рядом с распакованным треем — `orbita-bridge.log`. Автозапуск (по желанию, выключен по умолчанию): `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, значение `OrbitaBridge`.
- Телефон/браузер: настройки, PIN подключения, таймеры — в локальном хранилище приложения/браузера (`localStorage`).

## 9. Аккаунты, аналитика, сбор данных

- Аккаунтов и входа в RSI нет.
- В коде интерфейса, моста и APK нет библиотек аналитики, трекинга или отправки отчётов об ошибках (проверено поиском по исходникам `client/src`, `bridge/orbita-bridge`, `android-app/app/src`).
- Исходящие запросы в интернет, найденные в коде: проверка обновлений (мост и APK) и запрос цен UEX по номеру товара.
- Публичная веб-версия office.aibrogame.com/orbita/ отправляет анонимный счётчик открытий на тот же сервер: платформа и режим запуска, без идентификаторов. См. раздел о веб-приложении в конце документа.
- Разрешения APK: `INTERNET`, `VIBRATE`, `REQUEST_INSTALL_PACKAGES` (для обновления через системный установщик). См. [`AndroidManifest.xml`](../android-app/app/src/main/AndroidManifest.xml).

## 10. Правила CIG

Официальная документация: [Telemetry API — RSI Developers](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/). Сервис описан как предназначенный для производителей оборудования, разработчиков приложений, приборных панелей кокпита и companion-приложений. Правила использования: «Use the Telemetry service for hardware integration and for companion applications and devices. Do not use it to automate gameplay, to gain an unfair advantage, to abuse the game or its players, or to hack the game.» Там же: действия нужно запускать в ответ на действие игрока, а не в цикле или по таймеру; соединение телеметрии не шифруется, и открывать его другим компьютерам стоит только в доверенной сети.

---

# Architecture and data flow (English)

Versions: app 1.2.15, PC bridge 1.2.14.

**Components.** Web UI (React, `client/`, `shared/`, `data/`); web server for the hosted version (Express, `server/`, port 8080); Android APK, a WebView wrapper around the same UI plus the APK update checker (`android-app/`); Windows PC bridge (`bridge/orbita-bridge/`) and its Go tray (`bridge/orbita-bridge/tray/`). The released `orbita-bridge.exe` is the Node.js 22.24.0 Windows binary with the bridge code, `proto/`, the built UI `public/` and the tray embedded as a Node Single Executable Application ([`sea/build-sea.mjs`](../bridge/orbita-bridge/sea/build-sea.mjs)).

**What the bridge reads.** The official Star Citizen 5.0 Game Telemetry gRPC service on `127.0.0.1:2942` (`TelemetryStream`, `ListTriggerableActions`, `TriggerGameAction`). The telemetry passphrase, discovered from `--passphrase`, `SC_TELEMETRY_PASSPHRASE`, `bridge.config.json`, the game's `user.cfg` or `USER/Client/<id>/Profiles/default/attributes.xml`; it is used only for local calls to the game, never logged and never sent to the phone. The player's `actionmaps.xml`, only to find which key is bound for single key presses. The bridge does not read `Game.log`, does not read or modify game memory and does not modify game files.

**Ports and endpoints.**

| Port / address | Purpose | Access |
|---|---|---|
| `127.0.0.1:2942` | Star Citizen Game Telemetry API | this PC only |
| `2943` (default) | bridge HTTP UI, `/health`, WebSocket `/ws?token=<PIN>` | listens on `0.0.0.0` (all interfaces); no client-address filter |
| `2943` `/connect`, `/api/tray/status`, `/api/tray/qr.png` | QR/PIN page and tray status | localhost only, otherwise 403 |
| `2943` `/api/tray/shutdown` | tray shutdown | localhost + per-run token |
| `127.0.0.1:2944` | tray `POST /press`, one key press | localhost + per-run token |
| `https://office.aibrogame.com/orbita-bridge.json` | bridge update manifest | outbound HTTPS |
| `https://office.aibrogame.com/orbita-apk.json` | APK update manifest | outbound HTTPS |
| `https://api.uexcorp.space/2.0/commodities_prices?id_commodity=<id>` | "where to sell" prices | outbound HTTPS, commodity id only |

**LAN-only.** The bridge is meant for a home network, but the code does not restrict connections to local addresses: port 2943 is open on all interfaces. Protection is the PIN plus Windows Firewall (allow private networks only). Do not forward port 2943 on your router. Phone-to-bridge traffic is plain HTTP/WebSocket, not encrypted.

**Pairing.** On first start the bridge creates a 6-hex-character PIN (3 random bytes) stored in `%LOCALAPPDATA%\OrbitaBridge\pin.txt`. The QR code contains `http://<PC IP>:2943/?token=<PIN>`. A WebSocket with a wrong PIN gets 401. There is no failed-attempt lockout in the code.

**Commands.** `TriggerGameAction` messages must match an allowlist of official action IDs (plus actions reported by the game). `PressKey` accepts only 10 commands (power distribution, Decoy, Noise, auto-repair); the tray sends one `SendInput` key press only while `StarCitizen.exe` is the foreground window. One user tap produces one command or one key press; nothing is sent on a timer or in a loop. Limits: 8 commands per second per connection, at least 200 ms between key presses. The quantum jump button sends two API commands in a row from one tap.

**Updates.** The bridge checks `orbita-bridge.json` 4 seconds after start and every 6 hours (disable with `ORBITA_NO_UPDATE=1`); fields `version`, `url`, `sha256`; the new exe replaces the old one only if the SHA-256 matches; only https on `office.aibrogame.com` is accepted. The APK checks `orbita-apk.json` on launch at most once per ~6 hours and on demand; fields `version`, `versionCode`, `url`, `sha256`, `notes_ru`, `notes_en`; it asks before updating, verifies SHA-256 and the package name, and opens the Android system installer. Allowed hosts: `office.aibrogame.com`, `github.com` (redirects to `githubusercontent.com`).

**Stored data.** PC: `%LOCALAPPDATA%\OrbitaBridge\` (`pin.txt`, `bridge.log`, unpacked assets and tray, `updated.json`); optional autostart value `OrbitaBridge` in `HKCU\...\CurrentVersion\Run`, off by default. Phone/browser: settings, pairing PIN and timers in local storage.

**Accounts, analytics, data collection.** No accounts and no RSI login. No analytics, tracking or crash-reporting libraries were found in `client/src`, `bridge/orbita-bridge` or `android-app/app/src`. Outbound internet requests found in code: update checks and the UEX price lookup by commodity id. The public web version at office.aibrogame.com/orbita/ also sends an anonymous visit count to the same server (platform and browser/standalone mode, no identifier). APK permissions: `INTERNET`, `VIBRATE`, `REQUEST_INSTALL_PACKAGES`.

**CIG terms.** [Telemetry API — RSI Developers](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/): "Use the Telemetry service for hardware integration and for companion applications and devices. Do not use it to automate gameplay, to gain an unfair advantage, to abuse the game or its players, or to hack the game."

## Веб-приложение «Орбита» для iPhone

По адресу https://office.aibrogame.com/orbita/ приложение можно добавить на экран «Домой»: Safari → «Поделиться» → «На экран "Домой"». Сборка `npm run build` автоматически создаёт версионный service worker с полным набором файлов для запуска без сети. Данные игры, API и подключения к мосту не кэшируются.

Одна и та же сборка используется в APK и ПК-мосте, поэтому их `manifest.webmanifest` содержит относительные пути. Для публичного сайта nginx отдаёт по адресу `/orbita/manifest.webmanifest` файл `manifest-orbita.webmanifest` с путями `/orbita/`. Настройки nginx: [`deploy/orbita-pwa-http.conf`](../deploy/orbita-pwa-http.conf) (подключается в `http`) и [`deploy/orbita-pwa-location.conf`](../deploy/orbita-pwa-location.conf) (подключается в HTTPS-блок сервера). Значки и экраны запуска: `python3 scripts/make_pwa_assets.py`.

### Анонимный счётчик посещений

Только публичная веб-версия при каждом открытии отправляет запрос `/orbita/visit`. В отдельном журнале `/var/log/nginx/orbita-visits.log` сохраняются время, платформа (iOS, Android, desktop) и режим (браузер или приложение с экрана «Домой»). IP-адреса, cookies, идентификаторы посетителей и полная строка браузера в этот журнал не записываются. Журнал хранится 14 дней. APK и локальный ПК-мост этот счётчик не используют.

Посмотреть статистику на сервере: `sudo orbita-visits` (исходный скрипт [`deploy/orbita-visits.py`](../deploy/orbita-visits.py)).
