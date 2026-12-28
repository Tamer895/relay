# Bright Path English — Telegram-бот

AI-консультант учебного центра (IELTS / English) на Cloudflare Workers + Gemini.

## Откуда бот берёт инструкции

Бот читает общие настройки, базу знаний и поля квалификации из Firebase (`panel-6e766`, организация `org-northline`). Правки делаются в панели. Ответ и квалификация больше не зависят от локальных markdown-файлов.

Нужны Worker secrets / `.dev.vars`:

- `FIREBASE_SERVICE_ACCOUNT` — JSON service account
- `FIREBASE_PROJECT_ID=panel-6e766`
- `FIREBASE_ORG_ID=org-northline`

Заявка в панели создаётся с первого сохранённого хода, включая `/start`, и дальше дополняется той же карточкой. При передаче менеджеру заявка получает статус «Повторный контакт», а бот продолжает отвечать.

## Поведение

- История, sticky-модель, профиль клиента и фаза диалога хранятся в Cloudflare KV (`SESSIONS`, TTL 7 дней). `/start` не сбрасывает историю: бот отвечает заново из текущих настроек панели.
- Ответ строится из snapshot панели: настройки ассистента, активная база знаний и поля квалификации.
- `BOT_ENABLED=false` в `wrangler.toml` — игнор webhook с HTTP 200

## Редеплой

```bash
cd telegram
# .dev.vars: BOT_TOKEN=... и GEMINI_API_KEY=...
npm run deploy:full
# или только код/vars:
npm run deploy
```

Webhook (если ещё не стоит):

```
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://telegram-gemini-bot.tamernur7.workers.dev/&secret_token=<TELEGRAM_WEBHOOK_SECRET>
```

`secret_token` должен совпадать с секретом Worker `TELEGRAM_WEBHOOK_SECRET`. Если значения различаются, Worker отвечает Telegram `401 Unauthorized`, и сообщения не обрабатываются. После `npm run deploy:full` секрет Worker берётся из `.dev.vars`, поэтому webhook нужно зарегистрировать с этим же значением. При повторной регистрации не передавайте `drop_pending_updates=true`, чтобы недоставленные сообщения сохранились.

Логи: `npm run tail`

## Проверка

Проверяйте ответ по текущей базе знаний и настройкам панели, а не по старым локальным сценариям IELTS.

1. `/start` → консультант пишет первое сообщение из настроек панели  
2. Вопрос по курсу или услуге → ответ из активной базы знаний  
3. `/start` или первое сообщение → заявка появляется в панели; имя и телефон дополняют её позже  

## Не Pages Upload

Только Wrangler (`npm run deploy`), не zip в Pages.
