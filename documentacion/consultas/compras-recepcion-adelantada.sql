-- C-01: compras con recepción posterior al día en que se capturaron.
-- Solo lectura: lista los casos, no corrige nada.
-- El día de captura se calcula con la zona horaria del negocio, como en la aplicación.
-- compras_proveedor.creado_en quedó vacío (año 1) en compras anteriores a su corrección: en ese caso se usa la fecha en que se creó
-- la primera propuesta de costo de la compra. «fuente» dice cuál se usó; SIN FECHA requiere revisión manual.
-- Si una compra se editó después, la propuesta puede ser posterior a la captura original.
--
-- Uso: psql "<conexión>" -f documentacion/consultas/compras-recepcion-adelantada.sql
BEGIN TRANSACTION READ ONLY;

SELECT n.nombre_comercial AS negocio,
       s.nombre AS sucursal,
       p.nombre AS proveedor,
       c.tipo_documento AS documento,
       c.folio_documento AS folio,
       c.estado,
       dia.captura AS dia_captura,
       dia.fuente,
       c.fecha_documento,
       c.fecha_recepcion,
       c.fecha_recepcion - dia.captura AS dias_adelanto,
       c.id AS compra_id
FROM compras_proveedor c
JOIN negocios n ON n.id = c.negocio_id
JOIN sucursales s ON s.id = c.sucursal_id
JOIN proveedores p ON p.id = c.proveedor_id
LEFT JOIN LATERAL (
  SELECT min(pr.creado_en) AS creado_en
  FROM compras_proveedor_detalles d
  JOIN propuestas_costo_precio pr ON pr.compra_detalle_id = d.id
  WHERE d.compra_id = c.id
) propuesta ON true
CROSS JOIN LATERAL (
  SELECT CASE WHEN c.creado_en >= '2000-01-01' THEN c.creado_en ELSE propuesta.creado_en END AS instante,
         CASE WHEN c.creado_en >= '2000-01-01' THEN 'compra'
              WHEN propuesta.creado_en IS NOT NULL THEN 'propuesta'
              ELSE 'SIN FECHA' END AS fuente
) registro
CROSS JOIN LATERAL (
  SELECT (registro.instante AT TIME ZONE COALESCE(NULLIF(n.zona_horaria, ''), 'America/Mexico_City'))::date AS captura,
         registro.fuente
) dia
WHERE c.fecha_recepcion > dia.captura OR dia.captura IS NULL
ORDER BY registro.instante NULLS LAST;

ROLLBACK;
