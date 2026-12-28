#!/bin/bash
# Verbindet den Telegram-Bot mit der Website. Der Schluessel geht direkt zu Cloudflare und wird nicht gespeichert.
cd "$(dirname "$0")" || exit 1
export WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
API="${API:-https://seydo-fans.seydomusic.workers.dev}"
KEY="${KEY:-$(cat ../.private/admin-key)}"
W="${W:-npx --yes wrangler}"
FORM='^[0-9]+:[A-Za-z0-9_-]{30,}$'
echo; echo "1. Kopiere den Schluessel aus dem Chat mit @BotFather."
echo "2. Klick hier ins Terminal und druecke Enter. Einfuegen musst du nichts."
while :; do
  IFS= read -rs T || exit 1
  T=$(printf '%s' "$T" | tr -d '[:space:]')
  [[ "$T" =~ $FORM ]] || T=$(${PASTE:-pbpaste} | tr -d '[:space:]')
  [[ "$T" =~ $FORM ]] && break
  echo; echo "Noch kein Schluessel in der Zwischenablage. Kopiere nur den Schluessel und druecke hier nochmal Enter."
done
[ -n "$PASTE" ] || printf '' | pbcopy   # Zwischenablage leeren
echo
echo "Trage den Schluessel bei Cloudflare ein ..."
printf '%s' "$T" | $W secret put TELEGRAM_TOKEN --name seydo-fans >/dev/null || { echo "Das hat nicht geklappt."; exit 1; }
unset T
for i in $(seq 1 10); do
  OUT=$(curl -s -m 10 -X POST "$API/telegram/verbinden" -H "X-Key: $KEY")
  case "$OUT" in *'"ok":true'*) break;; esac
  sleep 3
done
LINK=$(printf '%s' "$OUT" | grep -oE 'https://t\.me/[A-Za-z0-9_]+\?start=[0-9a-f]+')
case "$OUT" in *'"ok":true'*) ;; *) echo "Telegram hat den Schluessel nicht angenommen: $OUT"; exit 1;; esac
echo; echo "Fertig! Schick deinem Bot jetzt am Handy diese Nachricht:"; echo
echo "   /start ${LINK##*=}"; echo
echo "Oder oeffne: $LINK"
