# Bright Path English — Instagram-бот

Тот же консультант, что в WhatsApp/Telegram: Cloudflare Workers + Gemini + **Instagram Messaging API with Unified Login** (`graph.facebook.com`).

## Не Pages Direct Upload

Только Wrangler (`npm run deploy`). Не грузите zip в Pages.

## Откуда бот берёт инструкции

Бот читает общие настройки, базу знаний и поля квалификации из Firebase. Правки делаются в панели. Нужен secret `FIREBASE_SERVICE_ACCOUNT` и vars `FIREBASE_PROJECT_ID`, `FIREBASE_ORG_ID`.

## Поведение

- `start` / `/start` не сбрасывает историю: фаза снова `open`, первое сообщение пишется из текущих настроек панели
- Ответ модели сначала уходит клиенту, факты диалога извлекаются вторым вызовом Gemini
- История, sticky-модель, профиль и фаза хранятся в Cloudflare KV (TTL 7 дней). Если KV пуст, диалог восстанавливается из Firestore
- Переписка и заявка пишутся в Firestore панели. Телефон берётся только из текста клиента, Instagram id номер не подставляет
- Фото, видео, голос и другие вложения без текста получают просьбу написать сообщение текстом
- Повтор того же `mid` не создаёт второй ответ. Выключенный ассистент всё равно записывает ход в панель
- Фаза диалога `open` / `closing` / `ended` — корректное завершение после прощания без лишних вопросов
- Ошибки API клиенту не показываются

## Поэтапный деплой

### 1. Meta / Instagram (Unified Login)

1. Professional (Business/Creator) Instagram-аккаунт, привязанный к Facebook Page / Business Portfolio
2. Meta app с продуктом Instagram / Messaging (Unified Login / Facebook Login)
3. Разрешения: **`instagram_basic`**, **`instagram_manage_messages`**
4. **Business Integration System User Access Token** (долгоживущий) — это `INSTAGRAM_ACCESS_TOKEN`
5. **Instagram Account ID** (`IG_ID`) — из назначенных аккаунтов System User:

```bash
curl -G "https://graph.facebook.com/v21.0/me/assigned_instagram_accounts" \
  --data-urlencode "access_token=INSTAGRAM_ACCESS_TOKEN" \
  --data-urlencode "fields=id,username"
```

6. Скопировать **App Secret** из настроек приложения

По умолчанию код ходит на `graph.facebook.com`. Send API: `POST /{IG_ID}/messages` с Bearer System User token.

### 2. Проект

```bash
cd instagram
npm install
cp .dev.vars.example .dev.vars
```

`.dev.vars`:

```
INSTAGRAM_ACCESS_TOKEN=...   # Business Integration System User Access Token
INSTAGRAM_ACCOUNT_ID=...     # Instagram Account ID (IG_ID)
WEBHOOK_VERIFY_TOKEN=придумайте_сами
META_APP_SECRET=...
GEMINI_API_KEY=...
```

`WEBHOOK_VERIFY_TOKEN` — любая ваша строка (не из Meta). Та же строка пойдёт в Verify token в дашборде.

### 3. Cloudflare

```bash
npx wrangler login
npm run deploy:full
```

URL вида: `https://instagram-gemini-bot.<subdomain>.workers.dev`

Проверка: откройте `/health`.

### 4. Политика конфиденциальности (для Meta)

Публичная страница:

```
https://instagram-gemini-bot.tamernur7.workers.dev/privacy
```

Вставьте этот URL в App Dashboard → Privacy Policy URL.

### 5. URL переадресации (Unified Login)

В Meta в поле «URL переадресации» укажите:

```
https://instagram-gemini-bot.tamernur7.workers.dev/auth/callback
```

Это **не** webhook. Нужен, чтобы Meta могла завершить вход и выдать токен.

### 6. Webhook в Meta

Callback URL:

```
https://instagram-gemini-bot.tamernur7.workers.dev/webhook
```

Verify token = значение из `.dev.vars`.

Object: **Instagram**. Подпишите поле **messages** (и при необходимости related messaging fields).

### 7. Подписка аккаунта

После токена подпишите Instagram-аккаунт на приложение:

```bash
curl -X POST \
  "https://graph.facebook.com/v21.0/INSTAGRAM_ACCOUNT_ID/subscribed_apps?subscribed_fields=messages&access_token=INSTAGRAM_ACCESS_TOKEN"
```

### 8. Тест

С **другого** Instagram напишите вашему professional-аккаунту в Direct:

1. `start`  
2. «Сколько стоит IELTS?»

Логи: `npm run tail`

## Переменные

| Имя | Где | Обязательно |
|-----|-----|-------------|
| `INSTAGRAM_ACCESS_TOKEN` | secret | да (System User Access Token) |
| `INSTAGRAM_ACCOUNT_ID` | secret | да (IG professional ID) |
| `WEBHOOK_VERIFY_TOKEN` | secret | да (придумать самим) |
| `GEMINI_API_KEY` | secret | да |
| `META_APP_SECRET` | secret | рекомендуется |
| `BUSINESS_NAME` | wrangler vars | нет |
| `GEMINI_MODEL` | wrangler vars | нет |
| `GRAPH_API_HOST` | wrangler vars | нет (`graph.facebook.com`) |
| `BOT_ENABLED` | wrangler vars | нет (`true`; `false` — игнор входящих, HTTP 200) |
