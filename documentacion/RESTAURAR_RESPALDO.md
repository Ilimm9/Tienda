# Restaurar un respaldo en local

Para respaldos `.dump` (formato custom de `pg_dump -Fc`). Se restauran con `pg_restore`; `psql` solo sirve para archivos `.sql`.

Ejecutar desde la raíz del proyecto, con el contenedor `postgres` corriendo.

## 1. Elegir el respaldo

```bash
ls -lt ~/backups/stockion/
```

## 2. Crear una base nueva

```bash
docker compose exec -T postgres createdb -U postgres <nombre_bd_destino>
```

Si responde `already exists`, usar otro nombre o confirmar que esa base está vacía (`Did not find any relations`):

```bash
docker compose exec -T postgres psql -U postgres -d <nombre_bd_destino> -c '\dt'
```

## 3. Restaurar

```bash
docker compose exec -T postgres \
  pg_restore -U postgres -d <nombre_bd_destino> \
  --no-owner --no-acl --single-transaction --exit-on-error \
  < <ruta_al_backup>
```

Ejemplo:

```bash
docker compose exec -T postgres createdb -U postgres stockion2912

docker compose exec -T postgres \
  pg_restore -U postgres -d stockion2912 \
  --no-owner --no-acl --single-transaction --exit-on-error \
  < ~/backups/stockion/stockion-2026-12-29-1336.dump
```

- `--no-owner --no-acl`: ignora dueños y permisos del servidor de origen.
- `--single-transaction`: si algo falla, no queda nada a medias.

## 4. Verificar

```bash
docker compose exec -T postgres psql -U postgres -d <nombre_bd_destino> -c '\dt'
```

## 5. Usar la base en la aplicación (opcional)

Cambiar `DB_NAME=<nombre_bd_destino>` en `.env` y recrear el backend:

```bash
docker compose up -d backend
```

El backend puede aplicar migraciones sobre esa base al arrancar.
