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

put_secret INSTAGRAM_ACCESS_TOKEN
put_secret INSTAGRAM_ACCOUNT_ID
put_secret WEBHOOK_VERIFY_TOKEN
put_secret GEMINI_API_KEY
put_secret META_APP_SECRET
put_secret FIREBASE_SERVICE_ACCOUNT

npm run deploy

echo ""
echo "Meta Callback URL:"
echo "https://instagram-gemini-bot.<subdomain>.workers.dev/webhook"
echo "Verify token must match WEBHOOK_VERIFY_TOKEN."
echo "Subscribe the Instagram account to messages, then DM 'start'. Logs: npm run tail"
