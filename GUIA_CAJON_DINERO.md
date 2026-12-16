# Guía: caja y cajón de dinero

## Cómo se abre el cajón

El cajón no se conecta a la computadora. Se conecta a la impresora de tickets con un cable parecido al de teléfono, y la impresora lo abre cuando imprime. Stockion imprime; la impresora abre el cajón.

## Configurar el equipo una sola vez

1. Conecta el cajón al puerto de cajón de la impresora (suele decir «DK» o «Cash drawer»), no al de red.
2. Instala el controlador del fabricante y deja la impresora de tickets como predeterminada.
3. En las preferencias del controlador, busca la opción del cajón («Cash drawer», «Abrir cajón» o «Periféricos») y elige que abra **antes de imprimir**. El nombre cambia según la marca.
4. Imprime una página de prueba: el cajón debe abrirse.
5. Para que Chrome no pregunte en cada venta, cierra todas sus ventanas y ábrelo con un acceso directo que termine en `--kiosk-printing`. En Windows, por ejemplo:
   `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing`
6. En Stockion, abre un cobro y marca **Imprimir al cobrar en este equipo**. Cada equipo guarda su propia elección.

## Uso diario

1. **Quien administra** entra a **Caja → Dejar fondo y abrir** y escribe cuánto dinero deja.
2. Se cobra normalmente. El cajón se abre al imprimir el ticket.
3. Para dar cambio sin vender: **Caja → Abrir cajón**. Pide el motivo y guarda persona y hora.
4. Todo dinero que se meta o se saque se anota con **Entrada** o **Retiro**.
5. Al terminar: **Contar y cerrar**. Se cuenta todo, incluido el fondo.

Debería haber = fondo + ventas en efectivo + entradas − salidas.

## Límites

- El cajón se abre con cualquier impresión de esa impresora, también con las reimpresiones.
- La llave del cajón lo abre sin que Stockion se entere.
- Abrirlo solo en pagos con efectivo, o sin imprimir, requiere instalar un programa adicional en el equipo.
