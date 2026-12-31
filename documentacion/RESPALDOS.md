# Respaldos automáticos en Cloudflare R2

Cada día a las 3:00 a. m. (Ciudad de México) el servidor extrae la base, la verifica, la cifra y la sube a R2. También se ejecuta a mano antes de cada despliegue.

Archivos: `deploy/respaldos/`. Requisitos previos: bucket `stockion-respaldos` privado, con sus reglas de retención y un token **Object Read & Write** limitado a ese bucket.

| Carpeta en R2 | Contenido | Retención |
| --- | --- | --- |
| `diarios/AAAA/MM/` | Uno por día | 30 días |
| `mensuales/AAAA/MM/` | Primer diario exitoso del mes | 365 días |
| `despliegues/AAAA/MM/` | Antes de cada despliegue | 30 días |

La retención la aplican las reglas del bucket (bucket lock y lifecycle), no el script.

Cada respaldo son dos archivos: `.dump.age` (la base) y `.totales.age` (conteos y sumas para comprobar la restauración).

## 1. Crear la llave (equipo local, una sola vez)

Instalar `age` y ejecutar:

```bash
mkdir -p ~/.config/stockion && chmod 700 ~/.config/stockion
age-keygen -o ~/.config/stockion/respaldos.key
```

Muestra la clave pública (`age1...`), que irá al servidor. El archivo contiene la privada.

> [!CAUTION]
> **Sin la llave privada ningún respaldo se puede recuperar.** Guarda su contenido en el gestor de contraseñas y en otra copia fuera de línea antes de continuar. Nunca la copies al servidor, Git o chat.

## 2. Crear el monitor

En Healthchecks.io crear un check con **Period: 1 day** y **Grace: 2 hours**, y confirmar el correo de aviso. Copiar su URL de ping. Avisa si el respaldo falla o si pasan 26 horas sin uno.

## 3. Instalar (servidor, una sola vez)

Con el código ya actualizado en `/opt/stockion`:

```bash
sudo apt update && sudo apt install -y age rclone curl
sudo install -d -m 755 /usr/local/lib/stockion/respaldos
sudo install -m 755 /opt/stockion/deploy/respaldos/respaldar.sh /usr/local/lib/stockion/respaldos/
sudo install -m 644 /opt/stockion/deploy/respaldos/totales.sql /usr/local/lib/stockion/respaldos/
sudo install -m 644 /opt/stockion/deploy/respaldos/stockion-respaldo.service /opt/stockion/deploy/respaldos/stockion-respaldo.timer /etc/systemd/system/
sudo install -d -m 700 /etc/stockion
sudo install -m 600 /opt/stockion/deploy/respaldos/respaldos.env.example /etc/stockion/respaldos.env
sudo nano /etc/stockion/respaldos.env
```

El último `install` reemplaza la configuración: no repetirlo después de llenarla. El script se copia fuera de `/opt/stockion` porque corre como `root` y ese directorio lo puede modificar otro usuario. Si cambia en el repositorio, repetir las líneas de `respaldar.sh`, `totales.sql` y las unidades, y luego `sudo systemctl daemon-reload`.

## 4. Probar y activar

```bash
sudo /usr/local/lib/stockion/respaldos/respaldar.sh diario
```

Debe terminar con `Listo`. Confirmar los archivos en R2 y la señal en el monitor. Después:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now stockion-respaldo.timer
systemctl list-timers stockion-respaldo.timer
```

## 5. Consultar o diagnosticar

```bash
sudo journalctl -u stockion-respaldo.service -n 50 --no-pager
```

Si falla, avisa al monitor y reintenta a los 15 minutos, hasta tres intentos.

## 6. Prueba de restauración (cada mes, equipo local)

1. En Cloudflare, descargar los dos archivos del mismo respaldo a una misma carpeta, sin cambiar sus nombres.
2. Con el PostgreSQL local corriendo:

   ```bash
   deploy/respaldos/probar-restauracion.sh ~/Downloads/stockion-AAAA-MM-DD-HHMMSS.dump.age ~/.config/stockion/respaldos.key
   ```

Crea una base nueva, restaura, compara todo y elimina esa base. Debe terminar con `CORRECTO`. Con `--conservar` al final, la base queda disponible para revisarla.

Borrar los archivos descargados al terminar.

## 7. Recuperar producción

Descifrar en el equipo local:

```bash
age -d -i ~/.config/stockion/respaldos.key -o stockion.dump stockion-AAAA-MM-DD-HHMMSS.dump.age
```

El `.dump` se restaura con [RESTAURAR_RESPALDO.md](RESTAURAR_RESPALDO.md). Contiene todos los datos sin cifrar: borrarlo al terminar.
