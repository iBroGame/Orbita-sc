# Политика безопасности / Security policy

## Поддерживаемые версии

Исправления безопасности выходят в последней версии. Берите файлы только из [последнего релиза](https://github.com/iBroGame/Orbita-sc/releases/latest).

| Версия | Поддержка |
|---|---|
| Приложение 1.2.15, мост 1.2.14 (релиз v1.2.15) | да |
| Более ранние | нет, обновитесь |

## Как сообщить об уязвимости

Не публикуйте подробности уязвимости в открытом Issue до исправления.

1. Если на GitHub доступна кнопка **Security → Report a vulnerability** (приватный отчёт), используйте её.
2. Иначе создайте [Issue](https://github.com/iBroGame/Orbita-sc/issues/new) с заголовком «Security: запрос приватного контакта» без технических деталей. Мы ответим, как передать подробности.

Укажите версию приложения и моста, что происходит и как воспроизвести. Мы постараемся ответить в течение нескольких дней.

## Что полезно знать

- Мост рассчитан на домашнюю сеть: порт 2943 слушает все интерфейсы ПК и защищён PIN. Не пробрасывайте порт 2943 в интернет.
- Подключение телефона к мосту идёт по HTTP/WebSocket без шифрования.
- Самообновление моста и обновление APK принимают файлы только по https с разрешённых адресов и проверяют SHA-256.
- Подробно о том, что делает мост: раздел «Безопасность и приватность» в [README](README.md#безопасность-и-приватность).

---

## English

**Supported versions:** security fixes go into the latest release only. Download files only from the [latest release](https://github.com/iBroGame/Orbita-sc/releases/latest).

**Reporting a vulnerability:** please do not disclose details in a public issue before a fix. If GitHub shows **Security → Report a vulnerability** (private reporting), use it. Otherwise open an [Issue](https://github.com/iBroGame/Orbita-sc/issues/new) titled "Security: private contact request" without technical details, and we will reply with a way to share them. Include the app and bridge versions, what happens and how to reproduce it.

**Notes:** the bridge is meant for a home network: port 2943 listens on all interfaces of the PC and is protected by a PIN, so do not forward it to the internet. The phone-to-bridge connection uses unencrypted HTTP/WebSocket. Bridge self-update and APK updates accept files only over https from allowed hosts and verify SHA-256. See the "Security and privacy" section of the [README](README.md#security-and-privacy).
