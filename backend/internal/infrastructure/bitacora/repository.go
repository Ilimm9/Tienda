package bitacora

import (
	"encoding/json"
	"fmt"
	"strings"

	bitacoraapp "tienda/backend/internal/application/bitacora"
	"tienda/backend/internal/domain/bitacora"
	"tienda/backend/internal/infrastructure"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

const (
	nombrePersona  = `COALESCE(NULLIF(btrim(COALESCE(p.nombres, '') || ' ' || COALESCE(p.primer_apellido, '')), ''), u.correo)`
	nombreEmpleado = `btrim(e.nombre || ' ' || e.primer_apellido)`
	nombreProducto = `COALESCE(pr.nombre, vp.nombre, '') || COALESCE(' · ' || pv.clave, '')`
	unirProducto   = `LEFT JOIN productos pr ON pr.id = pn.producto_id
		LEFT JOIN producto_variantes pv ON pv.id = pn.producto_variante_id
		LEFT JOIN productos vp ON vp.id = pv.producto_id`
	fotoCompra = `jsonb_build_object('Folio', %[1]s->>'folio_documento', 'Fecha', left(%[1]s->>'fecha_documento', 10), 'Forma de pago', %[1]s->>'forma_pago',
		'Total', %[1]s->>'total', 'Renglones', (SELECT count(*)::text FROM jsonb_array_elements(CASE jsonb_typeof(%[1]s->'detalles') WHEN 'array' THEN %[1]s->'detalles' ELSE '[]' END) x WHERE NOT COALESCE((x->>'cancelado')::boolean, false)))`
)

// Todas las partes devuelven, en este orden: id, creado_en, accion, usuario_id, sucursal_id, referencia, detalle,
// importe, es_costo, diferencia, cantidad, venta_por, venta_id, revisar, antes, despues.
var partes = map[string][]string{
	bitacora.GrupoVentas: {
		`SELECT v.id::text || ':cobro' AS id, v.creado_en, 'venta_cobrada' AS accion, v.usuario_id, v.sucursal_id, v.folio::text AS referencia, v.forma_pago::text AS detalle,
			v.total_centavos AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, v.id AS venta_id, false AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM ventas v WHERE v.negocio_id = @negocio`,
		`SELECT v.id::text || ':cancelacion' AS id, v.cancelada_en AS creado_en, 'venta_cancelada' AS accion, v.cancelada_por_usuario_id AS usuario_id, v.sucursal_id, v.folio::text AS referencia, COALESCE(v.motivo_cancelacion, '') AS detalle,
			v.total_centavos AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, v.id AS venta_id, true AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM ventas v WHERE v.negocio_id = @negocio AND v.estado = 'CANCELADA' AND v.cancelada_en IS NOT NULL`,
	},
	bitacora.GrupoCompras: {
		`SELECT c.id::text || ':compra' AS id, c.creado_en, 'compra_registrada' AS accion, c.capturado_por_usuario_id AS usuario_id, c.sucursal_id, c.folio_documento::text AS referencia, COALESCE(pro.nombre, '')::text AS detalle,
			round(c.total * 100)::bigint AS importe, true AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, false AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM compras_proveedor c LEFT JOIN proveedores pro ON pro.id = c.proveedor_id WHERE c.negocio_id = @negocio`,
		`SELECT ev.id::text AS id, ev.creado_en, CASE ev.tipo WHEN 'EDICION' THEN 'compra_editada' WHEN 'SUSPENSION' THEN 'compra_suspendida' WHEN 'COMPROBANTE_AGREGADO' THEN 'compra_comprobante_agregado'
			WHEN 'COMPROBANTE_QUITADO' THEN 'compra_comprobante_quitado' ELSE 'compra_reactivada' END AS accion,
			ev.usuario_id, c.sucursal_id, c.folio_documento::text AS referencia, COALESCE(ev.motivo, '') AS detalle,
			round(c.total * 100)::bigint AS importe, true AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, ev.tipo IN ('SUSPENSION', 'COMPROBANTE_QUITADO') AS revisar,
			CASE WHEN ev.tipo = 'EDICION' THEN ` + fmt.Sprintf(fotoCompra, "ev.antes") + ` END AS antes,
			CASE WHEN ev.tipo = 'EDICION' THEN ` + fmt.Sprintf(fotoCompra, "ev.despues") + ` END AS despues
		FROM compras_proveedor_eventos ev JOIN compras_proveedor c ON c.id = ev.compra_id WHERE c.negocio_id = @negocio`,
	},
	bitacora.GrupoCaja: {
		`SELECT s.id::text || ':apertura' AS id, s.abierta_en AS creado_en, 'caja_abierta' AS accion, s.abierta_por_usuario_id AS usuario_id, s.sucursal_id, k.nombre::text AS referencia, ''::text AS detalle,
			s.fondo_centavos AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, false AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM caja_sesiones s JOIN cajas k ON k.id = s.caja_id WHERE s.negocio_id = @negocio`,
		`SELECT s.id::text || ':cierre' AS id, s.cerrada_en AS creado_en, 'caja_cerrada' AS accion, s.cerrada_por_usuario_id AS usuario_id, s.sucursal_id, k.nombre::text AS referencia, COALESCE(s.nota, '')::text AS detalle,
			s.contado_centavos AS importe, false AS es_costo, s.diferencia_centavos AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, COALESCE(s.diferencia_centavos, 0) <> 0 AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM caja_sesiones s JOIN cajas k ON k.id = s.caja_id WHERE s.negocio_id = @negocio AND s.cerrada_en IS NOT NULL`,
		`SELECT m.id::text AS id, m.creado_en, CASE m.tipo WHEN 'ENTRADA' THEN 'caja_entrada' WHEN 'RETIRO' THEN 'caja_retiro' ELSE 'cajon_abierto' END AS accion, m.usuario_id, s.sucursal_id, k.nombre::text AS referencia, m.motivo::text AS detalle,
			CASE WHEN m.tipo <> 'APERTURA_CAJON' THEN m.importe_centavos END AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, m.tipo <> 'ENTRADA' AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM caja_movimientos m JOIN caja_sesiones s ON s.id = m.sesion_id JOIN cajas k ON k.id = s.caja_id
		WHERE s.negocio_id = @negocio AND m.tipo IN ('ENTRADA', 'RETIRO', 'APERTURA_CAJON')`,
	},
	// Sin permiso de costos no aparecen los cambios que solo tocaron el costo ni la marca por vender bajo costo.
	bitacora.GrupoPrecios: {
		eventosGuardados(bitacora.GrupoPrecios),
		`SELECT h.id::text AS id, h.creado_en, 'precio_cambiado' AS accion, h.usuario_id, h.sucursal_id, ` + nombreProducto + ` AS referencia, (CASE h.origen WHEN 'VALIDACION_DESHECHA' THEN 'Validación deshecha: ' ELSE '' END || COALESCE(h.motivo, CASE h.origen WHEN 'COMPRA_AUTORIZADA' THEN 'Autorizado desde una compra' ELSE '' END))::text AS detalle,
			NULL::bigint AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id,
			h.origen = 'VALIDACION_DESHECHA' OR COALESCE(h.precio_nuevo < h.precio_anterior, false) OR (@costos AND COALESCE(h.precio_nuevo < COALESCE(h.costo_nuevo, (
				SELECT x.costo_nuevo FROM historial_costo_precio_sucursal x WHERE x.sucursal_id = h.sucursal_id AND x.producto_negocio_id = h.producto_negocio_id
					AND x.creado_en <= h.creado_en AND x.costo_nuevo IS NOT NULL ORDER BY x.creado_en DESC LIMIT 1)), false)) AS revisar,
			jsonb_strip_nulls(jsonb_build_object('Precio', round(h.precio_anterior, 2)::text, 'Costo', CASE WHEN h.costo_nuevo IS NOT NULL THEN round(h.costo_anterior, 2)::text END)) AS antes,
			jsonb_strip_nulls(jsonb_build_object('Precio', round(h.precio_nuevo, 2)::text, 'Costo', round(h.costo_nuevo, 2)::text)) AS despues
		FROM historial_costo_precio_sucursal h JOIN producto_negocio pn ON pn.id = h.producto_negocio_id ` + unirProducto + `
		WHERE h.negocio_id = @negocio AND h.origen <> 'ALTA_INICIAL' AND (@costos OR h.precio_nuevo IS DISTINCT FROM h.precio_anterior)`,
	},
	bitacora.GrupoInventario: {
		`SELECT m.id::text AS id, m.creado_en, CASE m.tipo WHEN 'MERMA' THEN 'merma' ELSE 'existencia_ajustada' END AS accion, m.usuario_id, m.sucursal_id, ` + nombreProducto + ` AS referencia, COALESCE(m.motivo, '') AS detalle,
			CASE WHEN m.tipo = 'MERMA' THEN round(-m.cantidad::numeric * m.costo_unitario * 100)::bigint END AS importe, true AS es_costo, NULL::bigint AS diferencia,
			round(m.cantidad * 1000)::bigint AS cantidad, CASE WHEN m.tipo = 'MERMA' THEN COALESCE(m.referencia, 'PIEZA') ELSE COALESCE(pr.venta_por, vp.venta_por, 'PIEZA') END::text AS venta_por, NULL::uuid AS venta_id, m.cantidad < 0 AS revisar,
			jsonb_build_object('Existencia', round(m.stock_anterior::numeric, 3)::float8::text) AS antes, jsonb_build_object('Existencia', round(m.stock_nuevo::numeric, 3)::float8::text) AS despues
		FROM movimientos_inventario m JOIN producto_negocio pn ON pn.id = m.producto_negocio_id ` + unirProducto + `
		WHERE pn.negocio_id = @negocio AND m.tipo IN ('AJUSTE_MANUAL', 'MERMA')`,
	},
	bitacora.GrupoCatalogo: {eventosGuardados(bitacora.GrupoCatalogo)},
	bitacora.GrupoPersonal: {
		eventosGuardados(bitacora.GrupoPersonal),
		`SELECT i.id::text || ':envio' AS id, i.creado_en, 'invitacion_enviada' AS accion, i.invitado_por_usuario_id AS usuario_id, i.sucursal_id, COALESCE(` + nombreEmpleado + `, i.correo)::text AS referencia, COALESCE(r.nombre, '')::text AS detalle,
			NULL::bigint AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, false AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM invitaciones_negocio i LEFT JOIN empleados e ON e.id = i.empleado_id LEFT JOIN roles r ON r.id = i.rol_predeterminado_id WHERE i.negocio_id = @negocio`,
		`SELECT i.id::text || ':aceptada' AS id, i.aceptado_en AS creado_en, 'invitacion_aceptada' AS accion, i.aceptado_por_usuario_id AS usuario_id, i.sucursal_id, COALESCE(` + nombreEmpleado + `, i.correo)::text AS referencia, COALESCE(r.nombre, '')::text AS detalle,
			NULL::bigint AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, false AS revisar, NULL::jsonb AS antes, NULL::jsonb AS despues
		FROM invitaciones_negocio i LEFT JOIN empleados e ON e.id = i.empleado_id LEFT JOIN roles r ON r.id = i.rol_predeterminado_id WHERE i.negocio_id = @negocio AND i.aceptado_en IS NOT NULL`,
	},
}

func eventosGuardados(grupo string) string {
	return `SELECT b.id::text AS id, b.creado_en, b.accion::text AS accion, b.usuario_id, b.sucursal_id, b.descripcion AS referencia, ''::text AS detalle,
			NULL::bigint AS importe, false AS es_costo, NULL::bigint AS diferencia, NULL::bigint AS cantidad, ''::text AS venta_por, NULL::uuid AS venta_id, b.accion IN @por_revisar AS revisar, b.antes, b.despues
		FROM bitacora_eventos b WHERE b.negocio_id = @negocio AND b.accion IN @acciones_` + grupo
}

// Listar une lo que cada módulo ya guarda; las fechas se filtran fuera y PostgreSQL las empuja a cada parte.
func (r *Repository) Listar(negocioID uuid.UUID, filtro bitacoraapp.Filtro, corte *bitacoraapp.Corte, limite int) ([]bitacoraapp.Accion, error) {
	desde, hasta, err := infrastructure.LimitesPeriodo(r.db, negocioID, filtro.Periodo)
	if err != nil {
		return nil, err
	}
	var selects []string
	for _, grupo := range bitacora.Grupos {
		if filtro.Grupo != "" && filtro.Grupo != grupo {
			continue
		}
		for _, parte := range partes[grupo] {
			selects = append(selects, `SELECT '`+grupo+`'::text AS grupo, t.* FROM (`+parte+`) t`)
		}
	}
	datos := map[string]any{"negocio": negocioID, "sucursales": filtro.Sucursales, "generales": filtro.Generales, "desde": desde, "hasta": hasta,
		"costos": filtro.VerCostos, "por_revisar": bitacora.AccionesPorRevisar, "limite": limite}
	for grupo, acciones := range bitacora.AccionesGuardadas {
		datos["acciones_"+grupo] = acciones
	}
	condiciones := `a.creado_en >= @desde AND a.creado_en < @hasta AND (a.sucursal_id IN @sucursales OR (@generales AND a.sucursal_id IS NULL))`
	if filtro.UsuarioID != nil {
		condiciones += ` AND a.usuario_id = @usuario`
		datos["usuario"] = *filtro.UsuarioID
	}
	if filtro.Revisar {
		condiciones += ` AND a.revisar`
	}
	if corte != nil {
		condiciones += ` AND (a.creado_en, a.id) < (@corte_fecha, @corte_id)`
		datos["corte_fecha"], datos["corte_id"] = corte.CreadoEn, corte.ID
	}
	items := []bitacoraapp.Accion{}
	err = r.db.Raw(`SELECT a.*, COALESCE(`+nombrePersona+`, '') AS usuario, COALESCE(s.nombre, '') AS sucursal
		FROM (SELECT * FROM (`+strings.Join(selects, "\nUNION ALL\n")+`) a WHERE `+condiciones+` ORDER BY a.creado_en DESC, a.id DESC LIMIT @limite) a
		LEFT JOIN usuarios u ON u.id = a.usuario_id LEFT JOIN perfil_usuarios p ON p.usuario_id = u.id LEFT JOIN sucursales s ON s.id = a.sucursal_id
		ORDER BY a.creado_en DESC, a.id DESC`, datos).Scan(&items).Error
	return items, err
}

// Personas incluye a quien ya no trabaja aquí: sus acciones siguen en la bitácora.
func (r *Repository) Personas(negocioID uuid.UUID) ([]bitacoraapp.Persona, error) {
	items := []bitacoraapp.Persona{}
	err := r.db.Raw(`SELECT u.id, `+nombrePersona+` AS nombre FROM membresias_negocio m JOIN usuarios u ON u.id = m.usuario_id
		LEFT JOIN perfil_usuarios p ON p.usuario_id = u.id WHERE m.negocio_id = ? ORDER BY 2`, negocioID).Scan(&items).Error
	return items, err
}

func (r *Repository) Guardar(evento bitacora.Evento) error { return r.db.Create(&evento).Error }

const sucursalesDeEmpleado = `(SELECT string_agg(s.nombre || CASE WHEN a.es_principal THEN ' (principal)' ELSE '' END, ', ' ORDER BY s.nombre)
	FROM asignaciones_empleado_sucursal a JOIN sucursales s ON s.id = a.sucursal_id WHERE a.empleado_id = e.id AND a.activo)`

// fotos lista los campos que se comparan. Los datos de contacto del empleado solo se comparan, no se guardan.
var fotos = map[bitacora.Entidad]string{
	bitacora.EntidadProducto: `SELECT pr.nombre, '' AS contacto, jsonb_build_object('Nombre', pr.nombre, 'Descripción', pr.descripcion, 'Marca', ma.nombre, 'Presentación', pr.presentacion,
			'Contenido', btrim(COALESCE(pr.contenido::text, '') || ' ' || COALESCE(pr.unidad_contenido, '')), 'Unidad de medida', um.nombre, 'Se vende por', pr.venta_por,
			'Caducidad', CASE WHEN pr.requiere_caducidad THEN 'Sí' ELSE 'No' END, 'Perecedero', CASE WHEN pr.es_perecedero THEN 'Sí' ELSE 'No' END,
			'Categoría', (SELECT string_agg(c.nombre, ', ' ORDER BY c.nombre) FROM producto_categorias pc JOIN categorias c ON c.id = pc.categoria_id WHERE pc.producto_id = pr.id),
			'Código de barras', (SELECT string_agg(k.codigo, ', ' ORDER BY k.codigo) FROM producto_codigos k WHERE k.producto_id = pr.id OR k.producto_variante_id IN (SELECT id FROM producto_variantes WHERE producto_id = pr.id)),
			'Imagen', (SELECT string_agg(g.url, ', ' ORDER BY g.orden, g.url) FROM producto_imagenes g WHERE g.producto_id = pr.id),
			'Variantes', (SELECT string_agg(v.clave, ', ' ORDER BY v.clave) FROM producto_variantes v WHERE v.producto_id = pr.id AND v.activo),
			'Clave interna', (SELECT string_agg(o.sku_interno, ', ' ORDER BY o.sku_interno) FROM producto_negocio o WHERE o.producto_id = pr.id OR o.producto_variante_id IN (SELECT id FROM producto_variantes WHERE producto_id = pr.id)),
			'Proveedor', (SELECT string_agg(DISTINCT q.nombre, ', ') FROM producto_proveedor pp JOIN proveedores q ON q.id = pp.proveedor_id JOIN producto_negocio o ON o.id = pp.producto_negocio_id
				WHERE o.producto_id = pr.id OR o.producto_variante_id IN (SELECT id FROM producto_variantes WHERE producto_id = pr.id)),
			'Activo', CASE WHEN EXISTS (SELECT 1 FROM producto_negocio o WHERE o.activo AND (o.producto_id = pr.id OR o.producto_variante_id IN (SELECT id FROM producto_variantes WHERE producto_id = pr.id))) THEN 'Sí' ELSE 'No' END) AS campos
		FROM productos pr LEFT JOIN marcas ma ON ma.id = pr.marca_id LEFT JOIN unidades_medida um ON um.id = pr.unidad_medida_id WHERE pr.negocio_id = @negocio AND pr.id = @id`,
	bitacora.EntidadProveedor: `SELECT x.nombre, '' AS contacto, jsonb_build_object('Nombre', x.nombre, 'Razón social', x.razon_social, 'RFC', x.rfc, 'Teléfono', x.telefono, 'Correo', x.email,
			'Dirección', x.direccion, 'Activo', CASE WHEN x.activo THEN 'Sí' ELSE 'No' END) AS campos
		FROM proveedores x WHERE x.negocio_id = @negocio AND x.id = @id`,
	bitacora.EntidadEmpleado: `SELECT ` + nombreEmpleado + ` AS nombre, COALESCE(e.correo, '') || '|' || COALESCE(e.telefono, '') AS contacto,
			jsonb_build_object('Nombre', concat_ws(' ', e.nombre, e.segundo_nombre, e.primer_apellido, e.segundo_apellido), 'Número de empleado', e.numero_empleado, 'Puesto', pu.nombre, 'Estado', e.estado,
			'Contratación', e.contratado_en::text, 'Terminación', e.terminado_en::text) AS campos
		FROM empleados e LEFT JOIN puestos_negocio pu ON pu.id = e.puesto_id WHERE e.negocio_id = @negocio AND e.id = @id`,
	bitacora.EntidadAsignacion: `SELECT ` + nombreEmpleado + ` AS nombre, '' AS contacto, jsonb_build_object('Sucursales', ` + sucursalesDeEmpleado + `) AS campos
		FROM empleados e WHERE e.negocio_id = @negocio AND e.id = @id`,
	bitacora.EntidadInvitacion: `SELECT COALESCE(` + nombreEmpleado + `, i.correo) AS nombre, '' AS contacto, jsonb_build_object('Estado', i.estado) AS campos
		FROM invitaciones_negocio i LEFT JOIN empleados e ON e.id = i.empleado_id WHERE i.negocio_id = @negocio AND i.id = @id`,
	bitacora.EntidadRol: `SELECT r.nombre, '' AS contacto, jsonb_build_object('Nombre', r.nombre, 'Descripción', r.descripcion, 'Activo', CASE WHEN r.activo THEN 'Sí' ELSE 'No' END,
			'Permisos', (SELECT string_agg(pe.nombre, ', ' ORDER BY pe.codigo) FROM permisos_rol x JOIN permisos pe ON pe.id = x.permiso_id WHERE x.rol_id = r.id)) AS campos
		FROM roles r WHERE r.negocio_id = @negocio AND r.id = @id`,
	bitacora.EntidadReglaPrecios: `SELECT s.nombre, '' AS contacto, jsonb_build_object(
			'Al subir el costo', CASE COALESCE(c.conservar, 'PESOS') WHEN 'PORCENTAJE' THEN 'Conserva el porcentaje' ELSE 'Conserva la ganancia en pesos' END,
			'Redondeo', CASE COALESCE(c.redondeo, 'PESO') WHEN 'CINCUENTA' THEN 'A 50 centavos' WHEN 'NINGUNO' THEN 'Sin redondeo' ELSE 'Al peso' END,
			'Productos sin precio', trim_scale(COALESCE(c.margen_predeterminado, 0.30) * 100)::text || ' %',
			'Aviso por cambio de costo', trim_scale(COALESCE(c.aviso_costo, 0.15) * 100)::text || ' %') AS campos
		FROM sucursales s LEFT JOIN configuracion_precios_sucursal c ON c.sucursal_id = s.id WHERE s.negocio_id = @negocio AND s.id = @id`,
	bitacora.EntidadMembresia: `SELECT ` + nombrePersona + ` AS nombre, '' AS contacto,
			jsonb_build_object('Roles', (SELECT string_agg(r.nombre, ', ' ORDER BY r.nombre) FROM roles_membresia x JOIN roles r ON r.id = x.rol_id WHERE x.membresia_negocio_id = m.id)) AS campos
		FROM membresias_negocio m JOIN usuarios u ON u.id = m.usuario_id LEFT JOIN perfil_usuarios p ON p.usuario_id = u.id WHERE m.negocio_id = @negocio AND m.id = @id`,
}

func (r *Repository) Foto(entidad bitacora.Entidad, negocioID, id uuid.UUID) (*bitacora.Foto, error) {
	var filas []struct {
		Nombre, Contacto string
		Campos           []byte
	}
	consulta, ok := fotos[entidad]
	if !ok {
		return nil, fmt.Errorf("entidad de bitácora desconocida: %s", entidad)
	}
	if err := r.db.Raw(consulta, map[string]any{"negocio": negocioID, "id": id}).Scan(&filas).Error; err != nil || len(filas) == 0 {
		return nil, err
	}
	foto := &bitacora.Foto{Nombre: filas[0].Nombre, Contacto: filas[0].Contacto, Campos: map[string]string{}}
	return foto, json.Unmarshal(filas[0].Campos, &foto.Campos)
}
