#!/usr/bin/env bash
# Embeds scripts/lib into the scripts that must work on their own; --check only compares.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
mode='write'
if [[ "${1:-}" == --check ]]; then mode=check; shift; fi
targets=("$@")
if (($# == 0)); then targets=(x-ui.sh install.sh update.sh scripts/install-postgres-maintenance.sh); fi
temp=$(mktemp)
trap 'rm -f "$temp"' EXIT

embed() {
    awk -v block="$1" -v helper="$ROOT/scripts/lib/$2" '
      {sub(/\r$/, "")}
      $0 == "# BEGIN GENERATED " block " HELPERS" {
        found++; print; while ((getline line < helper) > 0) print line; close(helper); inside=1; next
      }
      $0 == "# END GENERATED " block " HELPERS" {inside=0}
      !inside {print}
      END {if(found!=1 || inside) exit 1}
    '
}

for target in "${targets[@]}"; do
    case "$target" in
        x-ui.sh | install.sh)
            embed TERMINAL terminal.sh < "$ROOT/$target" | embed 'IP SSL' ip-ssl.sh > "$temp"
            ;;
        update.sh | scripts/install-postgres-maintenance.sh)
            embed TERMINAL terminal.sh < "$ROOT/$target" > "$temp"
            ;;
        *)
            printf 'Unknown standalone script: %s\n' "$target" >&2
            exit 1
            ;;
    esac
    if [[ "$mode" == check ]]; then
        if ! cmp -s "$temp" "$ROOT/$target"; then
            printf 'Stale helpers in %s; run bash scripts/sync-shell-helpers.sh\n' "$target" >&2
            exit 1
        fi
    else
        cat "$temp" > "$ROOT/$target"
    fi
done
