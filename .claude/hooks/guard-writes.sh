#!/usr/bin/env bash
# guard-writes.sh — Garde PreToolUse scopée par agent (propriété des fichiers).
#
# Modèle : chaque fichier/artefact a UN garant (voir docs/team/process.md). Seul
# le garant peut l'écrire. Tout autre agent — y compris le `developer` pour les
# docs qu'il ne possède pas — est BLOQUÉ et doit passer par le garant (qui
# reviewe la demande et l'applique). Ce garde impose cette frontière, Write/Edit
# ET Bash (pour couvrir le contournement « supprime puis réécris »).
#
# Deux modes, déclarés en arguments dans le frontmatter de l'agent :
#
#   --allow P1 P2 …            (garants de docs)
#       L'agent ne peut écrire QUE dans P1, P2, … ; son Bash est LECTURE SEULE.
#
#   --deny P1 … [--except E1 …] (le developer)
#       L'agent peut écrire PARTOUT SAUF sous P1, … ; les E sont des exceptions
#       (ex: --deny docs --except docs/sprint/progress). Son Bash peut muter le
#       disque, sauf s'il vise un chemin protégé (Pi hors exceptions).
#
# Contrat hook : lit le JSON PreToolUse sur stdin. exit 0 = autorise,
# exit 2 = bloque (stderr renvoyé au sous-agent). Tout refus passe par exit 2 :
# un crash sortirait avec un code != 2 que Claude Code traite comme NON bloquant
# (fail-open) — d'où l'absence de `set -u` et les gardes fail-closed explicites.
set -o pipefail

# --- Parse des arguments -----------------------------------------------------
MODE=""
ALLOW=(); DENY=(); EXCEPT=()
bucket=""
for a in "$@"; do
  case "$a" in
    --allow)  MODE="allow"; bucket="allow" ;;
    --deny)   MODE="deny";  bucket="deny"  ;;
    --except) bucket="except" ;;
    *)
      case "$bucket" in
        allow)  ALLOW+=("$a") ;;
        deny)   DENY+=("$a") ;;
        except) EXCEPT+=("$a") ;;
        *)      ALLOW+=("$a"); MODE="allow" ;;  # rétrocompat : args nus = allow
      esac
      ;;
  esac
done
[ -z "$MODE" ] && MODE="allow"

INPUT="$(cat)"

if ! command -v jq >/dev/null 2>&1; then
  echo "guard-writes: 'jq' introuvable — validation impossible, blocage par sécurité." >&2
  exit 2
fi

TOOL="$(printf '%s' "$INPUT" | jq -r '.tool_name // empty')"

ROOT="${CLAUDE_PROJECT_DIR:-}"
[ -z "$ROOT" ] && ROOT="$(printf '%s' "$INPUT" | jq -r '.cwd // empty')"
[ -z "$ROOT" ] && ROOT="$PWD"
ROOT="$(realpath -m "$ROOT")"

# target_abs est-il DANS l'un des préfixes fournis ? ($2… = préfixes relatifs)
within() {
  local target_abs="$1"; shift
  local pfx pfx_abs
  for pfx in "$@"; do
    [ -z "$pfx" ] && continue
    pfx_abs="$(realpath -m "$ROOT/$pfx")"
    if [ "$target_abs" = "$pfx_abs" ] || [[ "$target_abs" == "$pfx_abs/"* ]]; then
      return 0
    fi
  done
  return 1
}

deny_write() {
  local shown="$1"
  {
    echo "⛔ Écriture refusée : $shown"
    if [ "$MODE" = "allow" ]; then
      echo "Cet agent ne peut écrire que dans : ${ALLOW[*]}"
    else
      echo "Cet agent ne peut PAS écrire sous : ${DENY[*]} (sauf ${EXCEPT[*]:-—})"
    fi
    echo "Ce fichier a un garant : tu ne le modifies pas toi-même."
    echo "  → décris le changement voulu dans un fichier que tu possèdes (finding/demande),"
    echo "  → l'orchestrateur dispatchera le GARANT du fichier, qui reviewe et applique si OK."
  } >&2
  exit 2
}

deny_bash() {
  local cmd="$1"
  {
    echo "⛔ Commande Bash refusée : elle mute un chemin protégé (garant tiers)."
    echo "   Commande : $cmd"
    echo "Pour ce fichier, passe par son garant via un finding/demande — pas de contournement Bash."
  } >&2
  exit 2
}

deny_bash_ro() {
  local cmd="$1"
  {
    echo "⛔ Bash en lecture seule pour cet agent : commande mutante refusée."
    echo "   Commande : $cmd"
    echo "Pour produire ton artefact, utilise l'outil Write dans : ${ALLOW[*]}"
    echo "Pour un fichier d'un autre garant, passe par lui via un finding/demande."
  } >&2
  exit 2
}

case "$TOOL" in
  Write|Edit|MultiEdit|NotebookEdit)
    FP="$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // .tool_input.notebook_path // empty')"
    if [ -z "$FP" ]; then
      echo "guard-writes: chemin d'édition introuvable — blocage par sécurité." >&2
      exit 2
    fi
    case "$FP" in
      /*) TARGET="$(realpath -m "$FP")" ;;
      *)  TARGET="$(realpath -m "$ROOT/$FP")" ;;
    esac
    if [ "$MODE" = "allow" ]; then
      within "$TARGET" "${ALLOW[@]}" && exit 0
      deny_write "$FP"
    else
      # deny-list : refusé si sous un DENY et hors de tout EXCEPT
      if within "$TARGET" "${DENY[@]}" && ! within "$TARGET" "${EXCEPT[@]}"; then
        deny_write "$FP"
      fi
      exit 0
    fi
    ;;

  Bash)
    CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')"
    [ -z "$CMD" ] && exit 0
    # Neutralise les redirections INOFFENSIVES (dup de descripteurs, /dev/null)
    # pour ne pas bloquer `npm test 2>&1 | tail` ou `… >/dev/null`.
    # Limite assumée (fail-safe) : un `>` nu de comparaison (ex: `awk '$3>100'`)
    # est vu comme une redirection.
    SCAN="$(printf '%s' "$CMD" | sed -E 's/[0-9]*>&[0-9-]//g; s/&>[[:space:]]*\/dev\/null//g; s/[0-9]*>>?[[:space:]]*\/dev\/null//g')"
    MUTATING=0
    if printf '%s' "$SCAN" | grep -Eq \
      '(^|[;&|[:space:]])(rm|rmdir|mv|cp|dd|truncate|ln|install|shred|chmod|chown|touch|mkdir)([[:space:]]|$)|>>?|(^|[[:space:]])tee([[:space:]]|$)|sed[[:space:]].*-i|--in-place|perl[[:space:]].*-i'
    then
      MUTATING=1
    fi
    [ "$MUTATING" = "0" ] && exit 0

    if [ "$MODE" = "allow" ]; then
      deny_bash_ro "$CMD"
    fi

    # deny-list : la mutation n'est bloquée que si elle vise un chemin protégé.
    # On retire d'abord les chemins d'exception, puis on cherche un préfixe DENY.
    PROBE="$SCAN"
    for e in "${EXCEPT[@]}"; do
      [ -z "$e" ] && continue
      PROBE="$(printf '%s' "$PROBE" | sed "s#${e//\//\\/}[^[:space:]]*##g")"
    done
    for d in "${DENY[@]}"; do
      [ -z "$d" ] && continue
      if printf '%s' "$PROBE" | grep -Eq "(^|[^A-Za-z0-9._/-])${d//\//\\/}(/|[[:space:]]|\$)"; then
        deny_bash "$CMD"
      fi
    done
    exit 0
    ;;

  *)
    exit 0
    ;;
esac
