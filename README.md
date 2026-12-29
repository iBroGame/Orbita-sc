# Орбита (Orbita) — Star Citizen MFD-компаньон

**Орбита** — бесплатный MFD корабля Star Citizen на телефоне или планшете рядом с ПК: живые щиты, корпус, питание, топливо и тревоги Луны, плюс кнопки управления кораблём.
Работает через официальный **Star Citizen 5.0 Game Telemetry API** и маленький ПК-мост для Windows; внутри ещё калькуляторы добычи, переработки, сальважа и чеклист грузов.

[Веб-версия](https://office.aibrogame.com/orbita/) · [Скачать APK](https://office.aibrogame.com/orbita.apk) · [Последний релиз](https://github.com/iBroGame/Orbita-sc/releases/latest) · [История версий](CHANGELOG.md) · [Сборка с нуля](BUILD.md) · [Архитектура и потоки данных](docs/ARCHITECTURE.md) · [English](#english)

> **This is an unofficial Star Citizen fan project, not affiliated with Cloud Imperium Games.**
> Это неофициальный фанатский проект по Star Citizen, не связанный с Cloud Imperium Games.

<p align="center">
  <img src="docs/screenshots/flight-deck.webp" width="230" alt="Полёт: щиты и боевой пульт">
  <img src="docs/screenshots/systems-deck.webp" width="230" alt="Системы и распределение энергии">
  <img src="docs/screenshots/mining.webp" width="230" alt="Добыча: пульт майнинга и расчёт раскола">
  <img src="docs/screenshots/luna-alerts.webp" width="230" alt="Луна: журнал тревог">
</p>

Все скриншоты сняты с [веб-версии](https://office.aibrogame.com/orbita/) в демо-режиме — интерфейс тот же, что в APK. Демо-режим работает без игры и без моста.

<p align="center"><img src="docs/screenshots/demo.webp" width="260" alt="Демо-режим Орбиты: экраны MFD, системы, тревоги Луны, добыча"></p>

## Безопасность и приватность

Коротко: мост — открытый исходный код в этом репозитории, он читает телеметрию игры на вашем ПК и показывает её телефону в домашней сети. Ниже — что именно он делает, со ссылками на код, чтобы это можно было проверить самому.

| Вопрос | Ответ | Где в коде |
|---|---|---|
| Что мост читает из игры? | Поток состояния игры из официального Game Telemetry API Star Citizen 5.0: мост подключается к нему на `127.0.0.1:2942` (этот сервер игра открывает только на самом ПК). Чтобы авторизоваться, мост сам находит пароль телеметрии (passphrase) в файлах игры: `user.cfg` или `USER/Client/<id>/Profiles/default/attributes.xml`. Для клавиш он читает ваши бинды из `actionmaps.xml`. `Game.log` мост не читает, память процесса игры не читает, файлы игры не изменяет. | [`grpc-client.mjs`](bridge/orbita-bridge/grpc-client.mjs), [`passphrase.mjs`](bridge/orbita-bridge/passphrase.mjs), [`tray/keys_windows.go`](bridge/orbita-bridge/tray/keys_windows.go) |
| Куда уходит телеметрия? | Только подключённым клиентам «Орбиты» по WebSocket, и только если клиент передал правильный PIN. Мост никуда не пересылает телеметрию и не сохраняет её на диск. На диск он пишет только служебные файлы в `%LOCALAPPDATA%\OrbitaBridge\`: PIN (`pin.txt`), журнал запуска и обновлений (`bridge.log`), распакованные файлы интерфейса и трея, отметку об обновлении. | [`server.mjs`](bridge/orbita-bridge/server.mjs) |
| Какие сетевые запросы делает мост? | Сам процесс моста выходит в интернет только за обновлением: при запуске и затем раз в 6 часов он запрашивает `https://office.aibrogame.com/orbita-bridge.json`, а если вышла новая версия — скачивает exe и ставит его только при совпадении SHA-256. Разрешены только https-адреса на `office.aibrogame.com`. Обновление можно отключить переменной `ORBITA_NO_UPDATE=1`. Остальные соединения моста локальные: `127.0.0.1:2942` (игра) и `127.0.0.1:2944` (передача нажатия клавиши внутри самого моста). | [`sea-entry.mjs`](bridge/orbita-bridge/sea-entry.mjs) |
| Какие порты открыты? | **2943/TCP** — веб-интерфейс и WebSocket для телефона. Мост слушает `0.0.0.0`, то есть все сетевые интерфейсы ПК, чтобы телефон мог подключиться по Wi-Fi; отдельного фильтра «только локальные адреса» в коде нет. Поэтому используйте его в домашней сети и разрешайте в брандмауэре Windows только **частную** сеть. Не пробрасывайте порт 2943 на роутере в интернет. **2944/TCP** — только `127.0.0.1`, доступен лишь программам на самом ПК. | `server.listen(port, host)` в [`server.mjs`](bridge/orbita-bridge/server.mjs), `startKeysEndpoint` в [`tray/keys_windows.go`](bridge/orbita-bridge/tray/keys_windows.go) |
| Как подключается телефон? | По PIN из 6 шестнадцатеричных символов. PIN создаётся один раз и хранится в `%LOCALAPPDATA%\OrbitaBridge\pin.txt`; QR-код просто содержит адрес ПК и этот PIN. Без верного PIN WebSocket закрывается с ответом 401. Страница с QR-кодом и PIN (`/connect`) открывается только на самом ПК (localhost), из сети она отвечает 403. | `loadOrCreatePin`, обработчик `upgrade` и `/connect` в [`server.mjs`](bridge/orbita-bridge/server.mjs) |
| Мост нажимает клавиши? | Да, но только по вашему нажатию кнопки в приложении — одно нажатие на один тап, как на стрим-деке. Разрешены только 10 команд: распределение энергии (оружие / двигатели / щиты, больше / меньше / поровну), ловушки Decoy и Noise, авторемонт. Клавиша берётся из вашего `actionmaps.xml`, иначе стандартная. Нажатие отправляется через Windows `SendInput` и **только если окно Star Citizen сейчас активно**, иначе мост ничего не нажимает. Не больше 8 команд в секунду от одного телефона и не чаще одного нажатия в 200 мс. | `KEY_COMMANDS` и `PressKey` в [`server.mjs`](bridge/orbita-bridge/server.mjs), [`tray/keys_parse.go`](bridge/orbita-bridge/tray/keys_parse.go), [`tray/keys_windows.go`](bridge/orbita-bridge/tray/keys_windows.go) |
| Есть ли макросы или автоматизация? | Нет. Мост не нажимает ничего сам: каждая команда в игру — это `TriggerGameAction` официального API или одно нажатие клавиши в ответ на тап пользователя. Команды API проходят через белый список официальных action ID. | `resolveSc50Action` в [`telemetry-normalizer.mjs`](bridge/orbita-bridge/telemetry-normalizer.mjs) |
| Что мост меняет в Windows? | По желанию — автозапуск: пункт «Автозапуск с Windows» в меню трея записывает путь к мосту в `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, права администратора не нужны. По умолчанию автозапуск выключен. Данные моста лежат в `%LOCALAPPDATA%\OrbitaBridge\`. | [`tray/win_core.go`](bridge/orbita-bridge/tray/win_core.go) |
| Аккаунты, аналитика, сбор данных? | Аккаунтов нет, логина в RSI нет. В интерфейсе нет аналитики и трекеров. Настройки, таймеры и PIN подключения хранятся только на устройстве. | `client/src` |
| Куда ещё ходит приложение на телефоне? | APK при запуске (не чаще раза в ~6 часов) проверяет `https://office.aibrogame.com/orbita-apk.json` и скачивает обновление только после вашего «Обновить», со сверкой SHA-256; установку подтверждает системное окно Android. Если открыть «куда сдать» для товара, интерфейс запрашивает цены у публичного API UEX Corp (`api.uexcorp.space`) — передаётся только номер товара, без данных игры; если запрос не удался, показывается встроенный снимок цен. Разрешения APK: интернет, вибрация и установка обновлений. | [`AppUpdater.kt`](android-app/app/src/main/java/com/aibrogame/orbita/AppUpdater.kt), [`AndroidManifest.xml`](android-app/app/src/main/AndroidManifest.xml), [`shared/uexSell.ts`](shared/uexSell.ts) |
| Пароль телеметрии игры? | Используется только для подключения к игре на `127.0.0.1:2942`. В журнал пишется лишь источник, откуда он найден, но не сам пароль; телефону он не передаётся. | [`passphrase.mjs`](bridge/orbita-bridge/passphrase.mjs), [`server.mjs`](bridge/orbita-bridge/server.mjs) |

### Game Telemetry и правила CIG

Официальная документация CIG: [Telemetry API — RSI Developers](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/). Там сказано, что сервис предназначен в том числе для companion-приложений и приборных панелей кокпита, и перечислены правила использования:

> Use the Telemetry service for hardware integration and for companion applications and devices. Do not use it to automate gameplay, to gain an unfair advantage, to abuse the game or its players, or to hack the game.

«Орбита» — companion-приложение: показывает состояние корабля и выполняет команды только по нажатию пользователя, без автоматизации игры.

Там же CIG предупреждает, что соединение с телеметрией не шифруется, и если разрешить подключения с других компьютеров, устройство в сети сможет прочитать пароль и телеметрию, поэтому так стоит делать только в сети, которой вы доверяете. Как это устроено у «Орбиты»: мост подключается к игре локально, на `127.0.0.1:2942`, а телефон получает данные от моста по домашней сети по обычному HTTP/WebSocket без шифрования, с защитой PIN. Пароль телеметрии игры телефону не передаётся. Используйте мост в своей домашней сети.

### Проверка файлов

Скачивайте только из [последнего релиза на GitHub](https://github.com/iBroGame/Orbita-sc/releases/latest) или с office.aibrogame.com и сверяйте SHA-256.

| Файл | Версия | SHA-256 |
|---|---|---|
| `orbita-bridge.exe` | мост 1.2.14 (в релизе v1.2.15) | `d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4` |
| `orbita-v1.2.15.apk` | приложение 1.2.15 | `9366b67643900237a8cfbbbde9878844a2088fa5e3e49fcc71ad12a240e67dc0` |

Windows (PowerShell):

```powershell
Get-FileHash .\orbita-bridge.exe -Algorithm SHA256
```

Linux / macOS: `sha256sum orbita-bridge.exe`. Android: сравнить можно, например, пересчитав хеш скачанного APK на ПК до установки.

Отчёты VirusTotal по этим хешам:
- [orbita-bridge.exe на VirusTotal](https://www.virustotal.com/gui/file/d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4)
- [orbita-v1.2.15.apk на VirusTotal](https://www.virustotal.com/gui/file/9366b67643900237a8cfbbbde9878844a2088fa5e3e49fcc71ad12a240e67dc0)

Если VirusTotal пишет, что файл не найден, значит этот файл туда ещё не загружали. Вы можете сами загрузить скачанный файл на [virustotal.com](https://www.virustotal.com/gui/home/upload) и проверить его.

### Сборка из исходников

Весь код открыт (некоммерческая лицензия PolyForm Noncommercial 1.0.0: собирать и менять для себя можно, продавать нельзя), поэтому мост и приложение можно собрать самому и сравнить поведение с готовыми файлами.

**ПК-мост (Node.js 20+):**

```bash
git clone https://github.com/iBroGame/Orbita-sc.git
cd Orbita-sc/bridge/orbita-bridge
npm install
node server.mjs          # рабочий режим, подключение к игре
node server.mjs --demo   # демо без игры
```

Подробности — в [`bridge/orbita-bridge/README_RU.txt`](bridge/orbita-bridge/README_RU.txt). Версия из исходников работает так же, как exe, но без трея, без нажатий клавиш (они выполняются треем) и без самообновления.

**Веб-приложение:**

```bash
npm install
npm test
npm run build
npm start                # http://127.0.0.1:8080
```

**Android APK:**

```bash
npm install
npm run build
./build-apk.sh 1.2.15    # нужен JDK 17 и Android SDK 34; ключ подписи задаётся вне репозитория
```

Подпись берётся из файла вне репозитория (`<path-to-keystore.env>` по умолчанию, см. `android-app/app/build.gradle.kts`). Никогда не коммитьте keystore и пароли. APK, собранный своим ключом, не встанет поверх официального: Android не даёт обновить приложение, подписанное другим ключом.

## Возможности

### Живой кокпит SC 5.0 (вкладка «Полёт»)
- Подключение к официальному **Star Citizen 5.0 Game Telemetry API** через локальный ПК-мост по домашней сети (LAN).
- Телеметрия: модель и производитель корабля, щиты по 4 граням, корпус, SCM/NAV и скорость, квантовый режим, H₂/QT топливо, шасси, двери, замки, свет, VTOL, остаток ловушек Decoy/Noise, состояние питания узлов ON/OFF, сигнализаторы, HP/вода/еда пилота, aUEC, локация.
- Команды в игру через официальный `TriggerGameAction`: щиты вперёд/назад/влево/вправо/баланс, SCM/NAV, шасси, двери/рампы, замки, свет, запрос посадки ATC, VTOL, квант, питание узлов. Опасные команды (катапульта, самоуничтожение) — только с удержанием 1.5 с.
- Честно о данных: SC 5.0 API v1 **не** передаёт пипсы питания, IR/EM-сигнатуры, температуры узлов, данные скана камней и отстрел ловушек — приложение их не выдумывает.

### Авто-тема MFD по производителю
Стиль MFD автоматически подстраивается под производителя корабля из телеметрии: **Anvil, Drake, Aegis, Origin, RSI, Crusader, MISC/Mirai, Argo**. В демо-режиме корабль можно выбрать вручную в меню настроек (шестерёнка).

### Живой голос Луны (вкладка «Луна»)
- Мгновенные локальные ответы по телеметрии (< 1 мс) и одиночные команды (Ловушки, Помехи, приоритет энергии, шасси, VTOL, свет, сканер, запрос посадки, шлюзы — ровно 1 нажатие, без макросов; опасные команды голосом отключены).
- Распознавание речи: в Android APK — через нативный `SpeechRecognizer` (разрешение `RECORD_AUDIO` запрашивается только при включении голоса; звук обрабатывается системной службой распознавания Android, обычно Google Speech — локально или на серверах Google в зависимости от ОС и офлайн-пакетов). В веб-версии — через Web Speech API браузера.
- Эхо-гейт ставит микрофон на паузу, пока говорит Луна; перебивание кнопкой «Говорить» срабатывает сразу.
- Фоновые ответы ИИ для свободных вопросов **выключены по умолчанию** и работают только со своим API-ключом пользователя (OpenAI, xAI, OpenRouter, локальная Ollama или свой OpenAI-совместимый endpoint): при включении текст вопроса и JSON телеметрии уходят напрямую выбранному провайдеру.

### Переключаемый MFD + тактильный пульт
- Зона приборов — переключаемые экраны MFD: `SELF STATUS` (щиты и броня), `POWER` (питание и системы), `FUEL & NAV` (топливо и статус), `COMMS` (Луна).
- Отдельный тактильный пульт с группами **Бой / Корабль / Системы / Луна**; авто-переключение Бой↔Корабль по SCM/NAV и выпущенному шасси.

### Майнинг и сальваж
- **Майнинг**: RS-сигнатуры и кластеры, калькулятор раскалывания, таймеры переработки, «куда сдать», плюс пульт: режим майнинга, модули 1–3, модификатор, сброс нестабильного груза (удержание 1.5 с).
- **Сальваж**: буфер SCU по кораблю (Vulture / Fortune / Reclaimer), «куда сдать», плюс пульт официальных команд сальважа: режим сальважа, модификаторы левый/правый/структурный, свести/развести лучи, ось разнесения, режим и сброс подвеса.

<p align="center">
  <img src="docs/screenshots/shields-power.webp" width="230" alt="Экран POWER: питание и системы">
  <img src="docs/screenshots/missile-alert.webp" width="230" alt="Тревога о пуске ракеты: ловушки и помехи">
  <img src="docs/screenshots/hauling.webp" width="230" alt="Чеклист грузов">
  <img src="docs/screenshots/settings.webp" width="230" alt="Настройки и выбор корабля для демо">
</p>

## ПК-мост для Windows (LAN)

### Готовый exe (рекомендуется)

Скачайте **последнюю версию** со страницы релиза: [последний релиз Orbita](https://github.com/iBroGame/Orbita-sc/releases/latest) (файлы `orbita-bridge.exe` и APK для телефона). Мост дальше обновляется сам. Прямая ссылка: https://office.aibrogame.com/orbita-bridge.exe

1. В Star Citizen включите **Game Telemetry** и **Game Telemetry Actions** (Options → Comms, FOIP & Head Tracking).
2. Запустите `orbita-bridge.exe`. Если Windows SmartScreen покажет «Неизвестный издатель» / «Windows защитила ваш компьютер», это нормально: exe не подписан. Нажмите **«Подробнее» → «Выполнить в любом случае»**.
3. Мост запустится в трее и покажет окно с QR-кодом и PIN (порт 2943). Если QR не виден, кликните левой кнопкой по иконке в трее.
4. В приложении «Орбита» отсканируйте QR-код или введите PIN — телефон и ПК свяжутся (оба устройства в одной домашней сети).
5. Мост обновляется сам: при запуске проверяет версию и подтягивает свежую.

<p align="center">
  <img src="docs/screenshots/pairing-qr.webp" width="260" alt="Окно моста с QR-кодом и PIN (демо-режим)">
  <img src="docs/screenshots/pairing-phone.webp" width="230" alt="Подключение к мосту в настройках приложения: адрес и PIN">
</p>

SHA-256 `orbita-bridge.exe`: `d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4`

### Из исходников (Node.js)

Папка `bridge/orbita-bridge` (подробно — `bridge/orbita-bridge/README_RU.txt`):

1. В Star Citizen включите **Game Telemetry** и **Game Telemetry Actions** (Options → Comms, FOIP & Head Tracking).
2. В папке `bridge/orbita-bridge` выполните `npm ci`, затем `node server.mjs` (нужен Node.js 20+; для проверки без игры — `node server.mjs --demo`). Разрешите Node.js в брандмауэре для частной сети. QR-код и PIN покажет консоль и страница `http://127.0.0.1:2943/connect`.
3. Отсканируйте QR-код из консоли камерой телефона — «Орбита» откроется и подключится к кораблю. Либо откройте настройки (шестерёнка) → «Мост 5.0» и введите адрес ПК и PIN.

Мост рассчитан на домашнюю сеть и пропускает команды только из белого списка официальных action ID.

## iPhone / iPad (iOS)

Аккаунт App Store не нужен. «Орбита» ставится на экран «Домой» как полноэкранное приложение (PWA):

1. Запустите ПК-мост `orbita-bridge.exe` (для проверки без игры — с параметром `--demo`).
2. Отсканируйте QR-код из консоли камерой iPhone или iPad — «Орбита» откроется в Safari и подключится к мосту.
3. Нажмите «Поделиться» → «На экран „Домой“». Запускайте с иконки Orbita: интерфейс открывается на весь экран, без панелей Safari, с отступами под Dynamic Island / вырез и полосу Home Indicator. Можно также открыть https://office.aibrogame.com/orbita/ и добавить её на экран «Домой» так же.

Экран не гаснет там, где Safari поддерживает Screen Wake Lock (iOS/iPadOS 16.4+ по HTTPS). Мост в локальной сети работает по обычному HTTP, поэтому на iPhone в этом режиме блокировку сна Safari может не дать — при необходимости отключите автоблокировку в настройках iOS.

## Android APK

Готовый APK публикуется в [релизах](https://github.com/iBroGame/Orbita-sc/releases/latest). Постоянная ссылка на свежий APK: https://office.aibrogame.com/orbita.apk. Сборка из исходников — в разделе [«Сборка из исходников»](#сборка-из-исходников).

**Обновление внутри приложения (с 1.2.15).** APK при запуске (не чаще раза в ~6 часов) проверяет https://office.aibrogame.com/orbita-apk.json и, если вышла новая версия, спрашивает «Доступна версия X. Обновить?». По кнопке «Обновить» приложение скачивает APK, сверяет SHA-256 и открывает системный установщик Android — установку всегда подтверждает пользователь. Проверить вручную: «О приложении» → «Проверить обновления». Версию 1.2.14 и старше нужно один раз обновить вручную, скачав APK из [последнего релиза](https://github.com/iBroGame/Orbita-sc/releases/latest).

## Частые вопросы

**Почему Windows SmartScreen пишет «Windows защитила ваш компьютер»?**
`orbita-bridge.exe` не подписан сертификатом издателя. SmartScreen показывает такое предупреждение для новых неподписанных программ, пока у файла не накопится репутация. Это не результат антивирусной проверки. Перед запуском сверьте SHA-256 с таблицей выше. Если хеш совпал, нажмите «Подробнее» → «Выполнить в любом случае». Если не совпал — не запускайте файл.

**Почему exe не подписан?**
Сертификат подписи кода платный и оформляется на проверенное юрлицо или разработчика; у проекта его пока нет. Поэтому проверка сейчас — открытый исходный код, SHA-256 и возможность собрать мост самому.

**Антивирус ругается на мост. Что делать?**
Мост собран как Node.js Single Executable Application и по нажатию кнопки в приложении отправляет одно нажатие клавиши через `SendInput` — такие действия иногда вызывают эвристику антивирусов. Проверьте файл на VirusTotal, сверьте SHA-256 и при желании соберите мост из исходников. Если считаете срабатывание ложным, сообщите через [Issues](https://github.com/iBroGame/Orbita-sc/issues).

**Нужен ли интернет?**
Для работы с игрой интернет не нужен: телефон и ПК общаются по домашней сети. Интернет нужен только для проверки обновлений и для живых цен UEX в «куда сдать».

**Как удалить?**
- Мост: в меню трея выберите «Выход». Если включали автозапуск, сначала выключите «Автозапуск с Windows» там же. Затем удалите `orbita-bridge.exe` и папку `%LOCALAPPDATA%\OrbitaBridge\`.
- Android: удалите приложение «Орбита» как обычно.
- iPhone: удалите иконку с экрана «Домой».

**Телефон не подключается к мосту.**
Проверьте, что телефон в той же Wi-Fi-сети, что и ПК (не в мобильной сети), и что брандмауэр Windows разрешил мост для частной сети. PIN должен совпадать с показанным в окне моста.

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

Ошибки и предложения: [Issues](https://github.com/iBroGame/Orbita-sc/issues). Сообщения об уязвимостях: см. [SECURITY.md](SECURITY.md). История версий: [CHANGELOG.md](CHANGELOG.md).

## Поддержать

Orbita полностью бесплатна: все функции открыты всем. Поддержать разработку можно добровольным донатом на Boosty: [boosty.to/ibrogame](https://boosty.to/ibrogame). Это благодарность сообщества, а не оплата доступа; платных ограничений нет.

---

## English

**Orbita** is a free Star Citizen ship MFD on a phone or tablet next to your PC: live shields, hull, power, fuel and Luna alerts, plus ship controls.
It uses the official **Star Citizen 5.0 Game Telemetry API** through a small Windows PC bridge, and also includes mining, refining and salvage calculators and a hauling checklist.

[Web version](https://office.aibrogame.com/orbita/) · [Download APK](https://office.aibrogame.com/orbita.apk) · [Latest release](https://github.com/iBroGame/Orbita-sc/releases/latest) · [Changelog](CHANGELOG.md) · [Build from scratch](BUILD.md) · [Architecture and data flow](docs/ARCHITECTURE.md)

<p align="center">
  <img src="docs/screenshots/flight-deck.webp" width="230" alt="Flight: shields and combat deck">
  <img src="docs/screenshots/systems-deck.webp" width="230" alt="Systems and power distribution">
  <img src="docs/screenshots/mining.webp" width="230" alt="Mining deck and rock-cracking calculator">
  <img src="docs/screenshots/luna-alerts.webp" width="230" alt="Luna alert log">
</p>

Screenshots are from the [web version](https://office.aibrogame.com/orbita/) in demo mode; the APK has the same UI. Demo mode works without the game and without the bridge.

### Features

- Live cockpit over the official **Star Citizen 5.0 Game Telemetry API** via a local Windows LAN bridge, with official `TriggerGameAction` controls (hazard actions require a 1.5 s hold).
- MFD theme auto-adapts to the ship manufacturer: Anvil, Drake, Aegis, Origin, RSI, Crusader, MISC/Mirai, Argo.
- Switchable MFD screens (Self Status, Power, Fuel & Nav, Comms) separated from a tactile control deck (Combat / Ship / Systems / Luna).
- Mining and Salvage tabs include calculator tools and tactile decks wired to official SC 5.0 actions.
- Live voice dialog with Luna (Luna tab): instant on-device telemetry readouts and whitelisted single-key commands (Decoys, Noise, power priority, landing gear, VTOL, headlights, radar ping, ATC request, doors; hazardous actions disabled by voice). Android APK uses native Android `SpeechRecognizer` (requests `RECORD_AUDIO` only when enabled; audio goes to the device's Android speech service, typically Google Speech); web uses browser Web Speech API. Optional streaming AI replies are **off by default**, require the user's own API key (stored in `localStorage`), and send only the question + live telemetry JSON directly to the user's chosen provider.
- Data honesty: the SC 5.0 API v1 does not expose power pips, IR/EM signatures, component temperatures or rock scan data, and Orbita does not fake them.

### Security and privacy

The bridge source is in this repository. Summary, with code references:

- **What it reads:** the game state stream from the official Star Citizen 5.0 Game Telemetry API on `127.0.0.1:2942`. To authenticate, it finds the telemetry passphrase in the game's `user.cfg` or `USER/Client/<id>/Profiles/default/attributes.xml`, and reads your key bindings from `actionmaps.xml`. It does not read `Game.log`, does not read game memory and does not modify game files. The passphrase is never logged and never sent to the phone. ([`grpc-client.mjs`](bridge/orbita-bridge/grpc-client.mjs), [`passphrase.mjs`](bridge/orbita-bridge/passphrase.mjs))
- **Where telemetry goes:** only to Orbita clients connected over WebSocket with the correct PIN. The bridge does not relay telemetry anywhere else. ([`server.mjs`](bridge/orbita-bridge/server.mjs))
- **Network calls:** the bridge process contacts the internet only to check for updates: `https://office.aibrogame.com/orbita-bridge.json` at start and every 6 hours. A new exe is installed only if its SHA-256 matches, and only https URLs on `office.aibrogame.com` are accepted. Set `ORBITA_NO_UPDATE=1` to disable updates. ([`sea-entry.mjs`](bridge/orbita-bridge/sea-entry.mjs))
- **Ports:** **2943/TCP** serves the UI and WebSocket. It listens on `0.0.0.0` (all interfaces) so a phone on the Wi-Fi can connect; the code does not restrict clients to local addresses. Use it on your home network, allow it in Windows Firewall for **private** networks only, and do not forward port 2943 on your router. **2944/TCP** is bound to `127.0.0.1` only.
- **Pairing:** a 6-character hex PIN, created once and stored in `%LOCALAPPDATA%\OrbitaBridge\pin.txt`. The QR code contains the PC address and the PIN. A WebSocket without the right PIN is rejected with 401. The QR/PIN page `/connect` is localhost-only.
- **Key presses:** only in response to your tap in the app, one key press per tap, like a stream deck. Only 10 commands are allowed: power distribution (weapons / engines / shields, increase / decrease / reset), Decoy and Noise countermeasures, and auto-repair. The key comes from your `actionmaps.xml` (or the default) and is sent with Windows `SendInput` **only while the Star Citizen window is focused**. Rate limits: 8 commands per second per phone, at most one key press per 200 ms.
- **No macros or automation:** every game command is an official `TriggerGameAction` or a single key press triggered by the user, and API commands must be on an allowlist of official action IDs.
- **Windows changes:** optional autostart, off by default, writes to `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (no administrator rights). Bridge data lives in `%LOCALAPPDATA%\OrbitaBridge\`.
- **No accounts, no analytics.** The phone app checks `https://office.aibrogame.com/orbita-apk.json` for updates and installs only after you tap "Update" and confirm in the Android installer. The "where to sell" lookup requests commodity prices from the public UEX Corp API (`api.uexcorp.space`), sending only the commodity id.

**CIG terms.** Official documentation: [Telemetry API — RSI Developers](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/). It says the service is meant for, among other things, companion applications and cockpit panels, and states: *"Use the Telemetry service for hardware integration and for companion applications and devices. Do not use it to automate gameplay, to gain an unfair advantage, to abuse the game or its players, or to hack the game."* Orbita is a companion app: it displays ship state and sends commands only on user input.

The same page warns that the telemetry connection is not encrypted and that allowing other computers to connect should be done only on a network you trust. Orbita connects to the game locally on `127.0.0.1:2942`; the phone receives data from the bridge over your home network via plain HTTP/WebSocket (not encrypted), protected by the PIN. The game's telemetry passphrase is not sent to the phone. Use the bridge on your home network.

### Verify the files

| File | Version | SHA-256 |
|---|---|---|
| `orbita-bridge.exe` | bridge 1.2.14 (in release v1.2.15) | `d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4` |
| `orbita-v1.2.15.apk` | app 1.2.15 | `9366b67643900237a8cfbbbde9878844a2088fa5e3e49fcc71ad12a240e67dc0` |

VirusTotal reports by hash: [orbita-bridge.exe](https://www.virustotal.com/gui/file/d4f02db3d1302766e4bf41e9378ca0466acea048964117f04c9a23024fb4f0e4) · [orbita-v1.2.15.apk](https://www.virustotal.com/gui/file/9366b67643900237a8cfbbbde9878844a2088fa5e3e49fcc71ad12a240e67dc0). If VirusTotal says the file was not found, it has not been uploaded there yet; you can upload the downloaded file yourself at [virustotal.com](https://www.virustotal.com/gui/home/upload).

### Build from source

```bash
git clone https://github.com/iBroGame/Orbita-sc.git
cd Orbita-sc/bridge/orbita-bridge
npm install
node server.mjs          # live mode (or: node server.mjs --demo)
```

The source version runs without the tray, without key presses (handled by the tray) and without self-update.

Web app: `npm install && npm test && npm run build && npm start`, then open http://127.0.0.1:8080.

Android APK: `npm run build && ./build-apk.sh 1.2.15` (JDK 17, Android SDK 34; the signing key is configured outside the repository). An APK signed with your own key will not install over the official one.

## Windows PC bridge (exe)

Download the **latest version** from the release page: [latest Orbita release](https://github.com/iBroGame/Orbita-sc/releases/latest) (`orbita-bridge.exe` and the phone APK). The bridge then updates itself. Direct link: https://office.aibrogame.com/orbita-bridge.exe

1. In Star Citizen, enable **Game Telemetry** and **Game Telemetry Actions** (Options → Comms, FOIP & Head Tracking).
2. Run `orbita-bridge.exe`. If Windows SmartScreen shows "Unknown publisher" / "Windows protected your PC", this is expected (the exe is unsigned): click **"More info" → "Run anyway"**.
3. The bridge starts in the tray and shows a window with a QR code and a PIN (port 2943). Left-click the tray icon to show the QR code again.
4. In the Orbita app, scan the QR code or enter the PIN to pair the phone with the PC (both on the same home network).
5. The bridge updates itself: on launch it checks the version and downloads the latest one.

<p align="center">
  <img src="docs/screenshots/pairing-qr.webp" width="260" alt="Bridge window with QR code and PIN (demo mode)">
  <img src="docs/screenshots/pairing-phone.webp" width="230" alt="Pairing in the app settings: address and PIN">
</p>

**In-app updates (since 1.2.15).** On launch (at most once per ~6 hours) the APK checks https://office.aibrogame.com/orbita-apk.json and, if a newer version exists, asks "Version X is available. Update?". "Update" downloads the APK, verifies its SHA-256 and opens the Android system installer — the user always confirms the installation. Manual check: About → "Check for updates". Version 1.2.14 and older must be updated once manually by downloading the APK from the [latest release](https://github.com/iBroGame/Orbita-sc/releases/latest).

## iPhone / iPad (iOS)

No App Store needed: start the PC bridge, scan the QR with the iPhone Camera, tap Share → Add to Home Screen for full-screen MFD mode. The layout respects the Dynamic Island / notch and the Home Indicator. The same works from https://office.aibrogame.com/orbita/.

## FAQ

**Why does SmartScreen say "Windows protected your PC"?** `orbita-bridge.exe` is not signed with a publisher certificate. SmartScreen shows this for new unsigned programs until they build reputation; it is not an antivirus detection. Check the SHA-256 against the table above first. If it matches, click "More info" → "Run anyway". If it does not match, do not run the file.

**Why is the exe unsigned?** A code-signing certificate costs money and is issued to a verified publisher; the project does not have one yet. For now you can rely on the open source, the SHA-256 checksums and building the bridge yourself.

**Does it need internet?** Not to work with the game: the phone and PC talk over your home network. Internet is used only for update checks and live UEX prices.

**How do I uninstall?** Bridge: choose "Выход" (Exit) in the tray menu; if you enabled autostart, turn off "Автозапуск с Windows" first. Then delete `orbita-bridge.exe` and the folder `%LOCALAPPDATA%\OrbitaBridge\`. Android: uninstall the Orbita app as usual. iPhone: remove the Home Screen icon.

**The phone cannot connect.** Make sure the phone is on the same Wi-Fi as the PC (not mobile data), Windows Firewall allowed the bridge on private networks, and the PIN matches the bridge window.

## Support

Orbita is completely free and every feature is open to everyone. If you want to support development, voluntary community donations are welcome on Boosty: [boosty.to/ibrogame](https://boosty.to/ibrogame). Donations are a thank-you, not a payment for access; nothing is paywalled.

## License

PolyForm Noncommercial 1.0.0 — see [LICENSE](LICENSE). You may use, study, build and modify Orbita for yourself and any noncommercial purpose; selling it, its builds or modified versions, or other commercial use requires the author's written permission. Releases up to and including v1.2.15 were published under MIT.

Лицензия PolyForm Noncommercial 1.0.0: собирать, изучать и менять «Орбиту» для себя можно, продавать её или её сборки нельзя без письменного разрешения автора. Релизы до v1.2.15 включительно выходили под MIT.

**Disclaimer:** This is an unofficial Star Citizen fan project, not affiliated with Cloud Imperium Games. Star Citizen®, Roberts Space Industries® and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC / Cloud Imperium Rights Ltd.
