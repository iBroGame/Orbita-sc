============================================================
  ORBITA BRIDGE — Star Citizen Alpha 5.0 Telemetry API
============================================================

Что это:
Локальный мост для Windows 11, который подключается к официальному
Telemetry API Star Citizen 5.0 (gRPC 127.0.0.1:2942) и раздаёт
живой кокпит «Орбиты» на твой телефон/планшет по домашнему Wi-Fi.

ЗАПУСК В 3 ШАГА:

1. Включи Telemetry API в Star Citizen 5.0:
   Options -> Comms, FOIP, VR & Head Tracking:
   - Game Telemetry = Yes
   - Game Telemetry Actions = Yes
   (Опционально: Game Telemetry Debug Info = Yes для FPS и пинга)

   Passphrase мост найдёт САМ из профиля игры (attributes.xml / user.cfg).
   Если игра установлена в нестандартную папку, укажи путь через:
   START_ORBITA_BRIDGE.bat --sc-dir "D:\Games\StarCitizen\LIVE"
   или передай фразу напрямую:
   START_ORBITA_BRIDGE.bat --passphrase "ТВОЯ_ФРАЗА"

2. Запусти START_ORBITA_BRIDGE.bat (или START_ORBITA_DEMO.bat для
   проверки без запуска игры).
   При первом запуске мост сам поставит зависимости (нужен Node.js 20+).
   Если Windows Firewall спросит разрешение для Node.js — разреши
   для «Частной сети» (Private network).

3. Отсканируй QR-код из консоли камерой телефона (или открой в браузере
   на ПК http://127.0.0.1:2943/connect).
   «Орбита» откроется на телефоне и сразу подключится к живому кораблю!

Безопасность:
- Мост работает только в локальной сети, ничего не отправляет в интернет.
- Подключение защищено одноразовым Session PIN (вшит в QR-код).
- Passphrase никуда не логируется и не передаётся в браузер.
- Команды фильтруются строгим белым списком официальных CIG action ID.
