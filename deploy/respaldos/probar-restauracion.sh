#!/usr/bin/env bash
# Restaura un respaldo cifrado en una base nueva y compara conteos y totales.
# Ejecutar en el equipo local, nunca en producción: necesita la llave privada.
# Uso: probar-restauracion.sh <archivo.dump.age> <llave-privada> [--conservar]
set -Eeuo pipefail
umask 077

if (( $# < 2 || $# > 3 )) || [[ "${3:---conservar}" != --conservar ]]; then
    echo "Uso: $0 <archivo.dump.age> <llave-privada> [--conservar]" >&2
    exit 2
fi
RESPALDO="$1"
LLAVE="$2"
CONSERVAR="${3:-}"
TOTALES="${RESPALDO%.dump.age}.totales.age"
DIRECTORIO="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_ARCHIVO="${COMPOSE_ARCHIVO:-$DIRECTORIO/../../docker-compose.yml}"
BASE="prueba_respaldo_$(date +%Y%m%d_%H%M%S)"
CREADA=no

for archivo in "$RESPALDO" "$TOTALES" "$LLAVE"; do
    [[ -r "$archivo" ]] || { echo "No se puede leer $archivo" >&2; exit 1; }
done

en_postgres() { docker compose -f "$COMPOSE_ARCHIVO" exec -T -e BASE="$BASE" postgres "$@"; }

TEMPORAL="$(mktemp -d)"
al_salir() {
    local codigo=$?
    trap - EXIT
    rm -rf -- "$TEMPORAL"
    # Solo se elimina la base que creó esta misma ejecución.
    if [[ "$CREADA" == si && -z "$CONSERVAR" ]]; then
        en_postgres sh -c 'dropdb -U "$POSTGRES_USER" "$BASE"' || echo "Quedó la base $BASE sin eliminar" >&2
    fi
    exit "$codigo"
}
trap al_salir EXIT

age -d -i "$LLAVE" -o "$TEMPORAL/base.dump" "$RESPALDO"
age -d -i "$LLAVE" -o "$TEMPORAL/esperados" "$TOTALES"

en_postgres sh -c 'createdb -U "$POSTGRES_USER" "$BASE"' </dev/null
CREADA=si
echo "Restaurando en $BASE"
en_postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$BASE" --no-owner --no-acl --single-transaction --exit-on-error' \
    <"$TEMPORAL/base.dump"
en_postgres sh -c 'psql -X -q -A -t -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$BASE" -f -' \
    <"$DIRECTORIO/totales.sql" >"$TEMPORAL/obtenidos"

if ! diff -u "$TEMPORAL/esperados" "$TEMPORAL/obtenidos"; then
    echo "FALLÓ: los datos restaurados no coinciden" >&2
    exit 1
fi
grep -E ' (ventas|compras_proveedor)(\.total(_centavos)?)? ' "$TEMPORAL/obtenidos" || true
echo "CORRECTO: coinciden $(wc -l <"$TEMPORAL/obtenidos") conteos y totales"
[[ -z "$CONSERVAR" ]] || echo "Base conservada: $BASE"
