#!/usr/bin/env bash
# Deploy Worker via Wrangler (not Pages). Reads secrets from .dev.vars or .env.
set -euo pipefail

cd "$(dirname "$0")/.."

if ! npx wrangler whoami >/dev/null 2>&1; then
  echo "Not logged in to Cloudflare. Run: npx wrangler login"
  echo "Then re-run: npm run deploy:full"
  exit 1
fi

SECRETS_FILE=""
if [[ -f .dev.vars ]]; then
  SECRETS_FILE=".dev.vars"
elif [[ -f .env ]]; then
  SECRETS_FILE=".env"
else
  echo "Missing .dev.vars (or .env). Copy .dev.vars.example and fill real values."
  exit 1
fi

echo "Using secrets from ${SECRETS_FILE}"

put_secret() {
  local key="$1"
  local value
  value="$(grep -E "^${key}=" "$SECRETS_FILE" | head -n1 | cut -d= -f2- | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
  if [[ -z "${value}" ]]; then
    echo "Skip empty ${key}"
    return 0
  fi
  printf '%s' "$value" | npx wrangler secret put "$key" >/dev/null
  echo "Set secret ${key}"
}

put_secret BOT_TOKEN
put_secret GEMINI_API_KEY
put_secret TELEGRAM_WEBHOOK_SECRET
put_secret FIREBASE_SERVICE_ACCOUNT

npm run deploy

echo ""
echo "Set webhook (replace TOKEN if needed):"
echo "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://telegram-gemini-bot.tamernur7.workers.dev/&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
echo "Then watch logs: npm run tail"
