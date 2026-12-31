#!/usr/bin/env bash
# Respalda PostgreSQL cifrado en Cloudflare R2.
# Uso: respaldar.sh diario | despliegue
# Termina con error si cualquier paso falla. Ver documentacion/RESPALDOS.md.
set -Eeuo pipefail
umask 077

TIPO="${1:-}"
case "$TIPO" in
    diario) CARPETA=diarios ;;
    despliegue) CARPETA=despliegues ;;
    *) echo "Uso: $0 diario|despliegue" >&2; exit 2 ;;
esac

DIRECTORIO="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
CONFIGURACION="${RESPALDOS_CONFIG:-/etc/stockion/respaldos.env}"
TEMPORAL=""
HEALTHCHECK_URL=""

registrar() { echo "[respaldo $TIPO] $*"; }

# Solo el diario avisa al monitor: un despliegue no debe ocultar que el diario dejó de correr.
avisar() {
    [[ "$TIPO" == diario && -n "$HEALTHCHECK_URL" ]] || return 0
    curl -fsS -m 10 --retry 3 -o /dev/null "$HEALTHCHECK_URL$1"
}

al_salir() {
    local codigo=$?
    trap - EXIT
    [[ -z "$TEMPORAL" ]] || rm -rf -- "$TEMPORAL"
    if (( codigo != 0 )); then
        registrar "FALLÓ (código $codigo). No hay respaldo nuevo confirmado." >&2
        avisar /fail || registrar "Tampoco se pudo avisar al monitor." >&2
    fi
    exit "$codigo"
}
trap al_salir EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

[[ -r "$CONFIGURACION" ]] || { echo "No se puede leer $CONFIGURACION" >&2; exit 1; }
# shellcheck source=/dev/null
source "$CONFIGURACION"
: "${R2_ENDPOINT:?}" "${R2_BUCKET:?}" "${R2_ACCESS_KEY_ID:?}" "${R2_SECRET_ACCESS_KEY:?}" "${AGE_CLAVE_PUBLICA:?}"
if [[ "$TIPO" == diario ]]; then : "${HEALTHCHECK_URL:?}"; fi
COMPOSE_ENV="${COMPOSE_ENV:-/opt/stockion/.env.production}"
COMPOSE_ARCHIVO="${COMPOSE_ARCHIVO:-/opt/stockion/compose.production.yaml}"

for programa in age curl docker flock rclone; do
    command -v "$programa" >/dev/null || { echo "Falta instalar $programa" >&2; exit 1; }
done

exec 9>"${RESPALDOS_BLOQUEO:-/run/lock/stockion-respaldo.lock}"
flock -w 900 9 || { echo "Otro respaldo sigue en curso" >&2; exit 1; }

# rclone lee el remoto `r2` del entorno: no se escriben credenciales en otro archivo.
export RCLONE_CONFIG=/dev/null
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare RCLONE_CONFIG_R2_REGION=auto
export RCLONE_CONFIG_R2_ENDPOINT="$R2_ENDPOINT"
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
# El token está limitado a un bucket y no puede comprobar ni crear buckets.
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
# rclone 1.60 (Ubuntu 24.04) consulta cada subida por versión y R2 responde 501.
# La integridad se comprueba después con `rclone check`.
export RCLONE_CONFIG_R2_NO_HEAD=true

en_postgres() {
    docker compose --env-file "$COMPOSE_ENV" -f "$COMPOSE_ARCHIVO" exec -T postgres "$@"
}

subir() {
    local destino="r2:$R2_BUCKET/$1"
    rclone copy --immutable "$TEMPORAL/subida" "$destino"
    rclone check --one-way "$TEMPORAL/subida" "$destino"
    registrar "Confirmado en $1/"
}

TEMPORAL="$(mktemp -d)"
mkdir "$TEMPORAL/subida"
AHORA="$(TZ=America/Mexico_City date +%Y-%m-%d-%H%M%S)"
ANIO="${AHORA:0:4}"
MES="${AHORA:5:2}"
NOMBRE="stockion-$AHORA"
MARCA="---TOTALES-$AHORA---"

# Los totales y pg_dump comparten la misma fotografía de la base: aunque haya
# ventas durante el respaldo, ambos describen exactamente los mismos datos.
# La salida estándar lleva solo el dump; los totales salen por la de errores.
registrar "Extrayendo la base"
{
    cat <<'SQL'
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS fotografia \gset
\setenv FOTOGRAFIA :fotografia
\! pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --snapshot="$FOTOGRAFIA" </dev/null
\if :SHELL_ERROR
SELECT 1/0 AS pg_dump_fallo;
\endif
SQL
    echo "\\o | cat >&2"
    echo "\\qecho $MARCA"
    cat "$DIRECTORIO/totales.sql"
    echo "\\qecho $MARCA"
    echo "\\o"
    echo "COMMIT;"
} | en_postgres sh -c 'exec psql -X -q -A -t -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f -' \
    >"$TEMPORAL/base.dump" 2>"$TEMPORAL/errores" || { cat "$TEMPORAL/errores" >&2; exit 1; }

sed -n "/^$MARCA\$/,/^$MARCA\$/{/^$MARCA\$/d;p}" "$TEMPORAL/errores" >"$TEMPORAL/totales"
grep -q '^filas ' "$TEMPORAL/totales" || { echo "No se obtuvieron los totales" >&2; exit 1; }

# Lee el archivo completo, no solo su índice.
registrar "Verificando el archivo"
en_postgres pg_restore -f /dev/null <"$TEMPORAL/base.dump"

registrar "Cifrando"
age -r "$AGE_CLAVE_PUBLICA" -o "$TEMPORAL/subida/$NOMBRE.dump.age" "$TEMPORAL/base.dump"
age -r "$AGE_CLAVE_PUBLICA" -o "$TEMPORAL/subida/$NOMBRE.totales.age" "$TEMPORAL/totales"
rm -f -- "$TEMPORAL/base.dump" "$TEMPORAL/totales"

subir "$CARPETA/$ANIO/$MES"

# Primer diario exitoso del mes: no depende de que el día 1 haya funcionado.
if [[ "$TIPO" == diario ]]; then
    codigo=0
    mensuales="$(rclone lsf "r2:$R2_BUCKET/mensuales/$ANIO/$MES" 2>"$TEMPORAL/errores")" || codigo=$?
    # Código 3: la carpeta todavía no existe.
    if (( codigo != 0 && codigo != 3 )); then cat "$TEMPORAL/errores" >&2; exit "$codigo"; fi
    if ! grep -q '\.totales\.age$' <<<"$mensuales"; then subir "mensuales/$ANIO/$MES"; fi
fi

registrar "Listo: $NOMBRE"
avisar "" || registrar "Respaldo guardado, pero no se pudo avisar al monitor." >&2
