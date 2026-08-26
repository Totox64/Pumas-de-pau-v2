#!/usr/bin/env bash
#
# smoke-us018.sh — Harnais de vérification en conditions déployées (US018-T03).
#
# Mappe, via curl, les critères d'acceptation d'US-018 (docs/sprint/backlog.md)
# qui sont automatisables en HTTP contre l'URL réellement déployée, topologie
# same-origin (DT-021/DT-024) : front sur `/`, API sous `/api/*`.
#
# Couverture (5 critères d'acceptation US-018, cf. docs/sprint/progress/US018-T03.md) :
#   1. Front HTTPS chargé (best effort HTTP ; le rendu visuel = procédure
#      navigateur du runbook, non automatisable par curl).
#   2. GET /api/health → 200 (API en ligne).
#   3. Inscription → login → cookie de session posé → cercle appliqué, contre
#      le back + D1/KV réels (pas un mock).
#   4. Visiteur `public` non connecté refusé sur une route interne (401
#      UNAUTHENTICATED sur /api/auth/me sans cookie).
#   5. Non-régression du site existant → NON couvert ici (ce dépôt ne connaît
#      pas l'URL/le contenu de référence du site existant) : voir la
#      procédure dédiée dans docs/sprint/runbook-deploiement-us018.md.
#
# Usage :
#   bash scripts/smoke-us018.sh
#   BASE_URL=https://pumasdepau.totoshomelab.com bash scripts/smoke-us018.sh
#
# Sortie : code 0 si tous les checks automatisables passent, non-zéro sinon.
# Chaque check est annoncé (echo) avant son verdict pour rester lisible en CI
# ou en exécution manuelle par l'humain.

set -uo pipefail

BASE_URL="${BASE_URL:-https://pumasdepau.totoshomelab.com}"
# Retire un éventuel `/` final pour éviter les doubles slashs dans les URLs.
BASE_URL="${BASE_URL%/}"

CURL_OPTS=(--silent --show-error --max-time 15)

FAILURES=0
COOKIE_JAR="$(mktemp)"
RESP_BODY="$(mktemp)"

cleanup() {
  rm -f "$COOKIE_JAR" "$RESP_BODY"
}
trap cleanup EXIT

# --- Helpers ---------------------------------------------------------------

# ok/fail impriment un verdict lisible et incrémentent FAILURES si besoin.
ok() {
  echo "  [OK] $1"
}

fail() {
  echo "  [FAIL] $1"
  FAILURES=$((FAILURES + 1))
}

# Extraction JSON minimale (pas de dépendance à jq) : cherche `"key":"value"`
# dans un flux JSON compact (suffisant pour les réponses plates de l'API).
json_field() {
  local field="$1"
  local file="$2"
  sed -n "s/.*\"${field}\"[[:space:]]*:[[:space:]]*\"\\([^\"]*\\)\".*/\\1/p" "$file" | head -n1
}

# --- Check 1 (partiel) : front HTTPS joignable -----------------------------
# Best effort : atteste que l'origine répond en 200 sur `/`. Ne prouve PAS que
# la page de connexion s'affiche réellement (rendu Angular) — ce volet reste
# une procédure navigateur (cf. runbook).
check_front_reachable() {
  echo "Critère 1 (partiel) — GET ${BASE_URL}/ répond 200 (HTTPS joignable)"
  local status
  status=$(curl "${CURL_OPTS[@]}" -o /dev/null -w '%{http_code}' "${BASE_URL}/")
  if [ "$status" = "200" ]; then
    ok "GET / → ${status}"
  else
    fail "GET / → ${status} (attendu 200) — voir aussi la procédure navigateur du runbook"
  fi
}

# --- Check 2 : API en ligne -------------------------------------------------
check_health() {
  echo "Critère 2 — GET ${BASE_URL}/api/health répond 200"
  local status
  status=$(curl "${CURL_OPTS[@]}" -o "$RESP_BODY" -w '%{http_code}' "${BASE_URL}/api/health")
  if [ "$status" = "200" ]; then
    ok "GET /api/health → ${status}"
  else
    fail "GET /api/health → ${status} (attendu 200)"
  fi
}

# --- Check 3 : inscription → login → cookie → cercle appliqué --------------
check_register_login_circle() {
  echo "Critère 3 — inscription → login → cookie de session → cercle appliqué"

  local email="smoke-us018+$(date +%s)@example.invalid"
  local password="Sm0ke-Test-Pwd!"

  local status
  status=$(curl "${CURL_OPTS[@]}" -o "$RESP_BODY" -w '%{http_code}' \
    -X POST "${BASE_URL}/api/auth/register" \
    -H 'Content-Type: application/json' \
    -d "{\"email\":\"${email}\",\"password\":\"${password}\"}")
  if [ "$status" = "201" ]; then
    ok "POST /api/auth/register → ${status} (compte ${email} créé)"
  else
    fail "POST /api/auth/register → ${status} (attendu 201)"
    return
  fi

  status=$(curl "${CURL_OPTS[@]}" -o "$RESP_BODY" -w '%{http_code}' \
    -c "$COOKIE_JAR" \
    -X POST "${BASE_URL}/api/auth/login" \
    -H 'Content-Type: application/json' \
    -d "{\"email\":\"${email}\",\"password\":\"${password}\"}")
  if [ "$status" = "200" ]; then
    ok "POST /api/auth/login → ${status}"
  else
    fail "POST /api/auth/login → ${status} (attendu 200)"
    return
  fi

  # Nom du cookie de session : `pumas_session` (apps/api/src/auth/cookies.ts,
  # SESSION_COOKIE). `HttpOnly` + `Secure` : curl le capture quand même via
  # `-c` (le jar Netscape n'est pas soumis aux restrictions du navigateur).
  if grep -q 'pumas_session' "$COOKIE_JAR" 2>/dev/null; then
    ok "cookie de session \"pumas_session\" posé (capturé dans le jar après login)"
  else
    fail "cookie \"pumas_session\" absent du jar après login"
    return
  fi

  status=$(curl "${CURL_OPTS[@]}" -o "$RESP_BODY" -w '%{http_code}' \
    -b "$COOKIE_JAR" \
    "${BASE_URL}/api/auth/me")
  if [ "$status" = "200" ]; then
    ok "GET /api/auth/me (avec cookie) → ${status}"
  else
    fail "GET /api/auth/me (avec cookie) → ${status} (attendu 200)"
    return
  fi

  local role
  role=$(json_field 'role' "$RESP_BODY")
  if [ "$role" = "membre-joueur" ]; then
    ok "cercle appliqué : role=\"${role}\" (rôle par défaut à l'inscription)"
  else
    fail "cercle inattendu dans /api/auth/me : role=\"${role}\" (attendu \"membre-joueur\")"
  fi
}

# --- Check 4 : visiteur public refusé sur route interne ---------------------
check_public_denied() {
  echo "Critère 4 — visiteur public (sans cookie) refusé sur route interne"
  local status
  status=$(curl "${CURL_OPTS[@]}" -o "$RESP_BODY" -w '%{http_code}' \
    "${BASE_URL}/api/auth/me")
  if [ "$status" = "401" ]; then
    ok "GET /api/auth/me (sans cookie) → ${status}"
  else
    fail "GET /api/auth/me (sans cookie) → ${status} (attendu 401)"
    return
  fi

  local code
  code=$(json_field 'code' "$RESP_BODY")
  if [ "$code" = "UNAUTHENTICATED" ]; then
    ok "code d'erreur UNAUTHENTICATED renvoyé (invitation à se connecter côté front)"
  else
    fail "code d'erreur inattendu : \"${code}\" (attendu \"UNAUTHENTICATED\")"
  fi
}

# --- Exécution ---------------------------------------------------------------

echo "=== Smoke US-018 — base URL: ${BASE_URL} ==="
echo

check_front_reachable
echo
check_health
echo
check_register_login_circle
echo
check_public_denied
echo

echo "Critère 5 (non-régression du site existant) — NON couvert par ce script,"
echo "voir la procédure dédiée dans docs/sprint/runbook-deploiement-us018.md."
echo

if [ "$FAILURES" -eq 0 ]; then
  echo "=== Résultat : TOUS LES CHECKS AUTOMATISABLES SONT VERTS ==="
  exit 0
else
  echo "=== Résultat : ${FAILURES} CHECK(S) EN ÉCHEC ==="
  exit 1
fi
