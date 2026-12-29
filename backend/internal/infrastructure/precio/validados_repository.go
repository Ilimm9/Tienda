package precio

import (
	"errors"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	precioapp "tienda/backend/internal/application/precio"
	compradomain "tienda/backend/internal/domain/compra"
	preciodomain "tienda/backend/internal/domain/precio"
	"tienda/backend/internal/infrastructure"
)

const (
	nombrePersona  = `COALESCE(NULLIF(btrim(COALESCE(pf.nombres, '') || ' ' || COALESCE(pf.primer_apellido, '')), ''), u.correo)`
	nombreProdSQL  = `COALESCE(pr.nombre, vp.nombre) || COALESCE(' · ' || pv.clave, '')`
	unirProductoPN = `LEFT JOIN productos pr ON pr.id = pn.producto_id LEFT JOIN producto_variantes pv ON pv.id = pn.producto_variante_id LEFT JOIN productos vp ON vp.id = pv.producto_id`

	// enVigorSQL deja fuera las validaciones deshechas y los propios eventos de deshacer: lo que queda es la
	// secuencia de cambios que explica el costo y el precio de hoy. `h` es el evento.
	enVigorSQL = `h.origen <> '` + preciodomain.OrigenValidacionDeshecha + `' AND NOT (h.origen = '` + preciodomain.OrigenCompraAutorizada + `' AND EXISTS (
		SELECT 1 FROM historial_costo_precio_sucursal x WHERE x.propuesta_origen_id = COALESCE(h.propuesta_origen_id, h.propuesta_id)
			AND x.origen = '` + preciodomain.OrigenValidacionDeshecha + `' AND x.creado_en >= h.creado_en))`

	// eventoSQL une cada propuesta `p` con el cambio que hizo al validarse; vacío si no cambió lo vigente.
	eventoSQL = `LEFT JOIN LATERAL (SELECT h.* FROM historial_costo_precio_sucursal h
		WHERE (h.propuesta_origen_id = p.id OR h.propuesta_id = p.id) AND h.origen = '` + preciodomain.OrigenCompraAutorizada + `' AND ` + enVigorSQL + `
		ORDER BY h.creado_en DESC LIMIT 1) ev ON true`

	// sinRegistroSQL: las validaciones anteriores a propuesta_origen_id guardaron como «anterior» el precio de cuando se
	// capturó la compra, no el que había al validar. Ese dato no sirve para regresar el precio ni para la etiqueta.
	sinRegistroSQL = `(ev.id IS NOT NULL AND ev.propuesta_origen_id IS NULL)`

	cambioPrecioSQL = `ev.propuesta_origen_id IS NOT NULL AND ev.precio_nuevo IS DISTINCT FROM COALESCE(ev.precio_anterior, 0)`

	// etiquetaSQL: solo hay etiqueta que cambiar si cambió el precio y sigue siendo el último cambio por compra.
	etiquetaSQL = `CASE WHEN ` + sinRegistroSQL + ` THEN '` + precioapp.EtiquetaSinRegistro + `' WHEN NOT (` + cambioPrecioSQL + `) THEN '` + precioapp.EtiquetaSinCambio + `'
		WHEN ev.etiqueta_cambiada_en IS NOT NULL THEN '` + precioapp.EtiquetaCambiada + `'
		WHEN ps.precio_venta = COALESCE(ev.precio_anterior, 0) OR EXISTS (SELECT 1 FROM historial_costo_precio_sucursal h
			WHERE h.sucursal_id = p.sucursal_id AND h.producto_negocio_id = p.producto_negocio_id AND h.creado_en > ev.creado_en
				AND h.origen = '` + preciodomain.OrigenCompraAutorizada + `' AND h.precio_nuevo IS DISTINCT FROM h.precio_anterior AND ` + enVigorSQL + `) THEN '` + precioapp.EtiquetaReemplazada + `'
		ELSE '` + precioapp.EtiquetaPendiente + `' END`
)

// errVistaPrevia deshace la transacción de RevisarDeshacer: no debe quedar ningún cambio.
var errVistaPrevia = errors.New("vista previa")

// RevisarDeshacer dice qué pasaría al deshacer, con las mismas comprobaciones que Deshacer.
func (r *Repository) RevisarDeshacer(businessID, proposalID uuid.UUID) (precioapp.Deshacer, error) {
	var previa precioapp.Deshacer
	err := r.db.Transaction(func(tx *gorm.DB) error {
		validacion, err := bloquearValidacion(tx, businessID, proposalID)
		if err != nil {
			return err
		}
		previa = validacion.Deshacer
		return errVistaPrevia
	})
	if errors.Is(err, errVistaPrevia) {
		err = nil
	}
	return previa, err
}

// Deshacer regresa lo vigente a lo que había antes de validar y deja la propuesta pendiente. El historial solo
// crece: agrega quién deshizo y por qué. Si el producto cambió después, no toca nada y dice qué lo impide.
func (r *Repository) Deshacer(businessID, userID, proposalID uuid.UUID, motivo string) (preciodomain.Propuesta, error) {
	var propuesta preciodomain.Propuesta
	err := r.db.Transaction(func(tx *gorm.DB) error {
		validacion, err := bloquearValidacion(tx, businessID, proposalID)
		if err != nil {
			return err
		}
		if validacion.Impedimento != "" {
			return &precioapp.ErrNoDeshacer{Motivo: validacion.Impedimento}
		}
		propuesta = validacion.propuesta
		evento := preciodomain.HistorialCostoPrecioSucursal{NegocioID: businessID, SucursalID: propuesta.SucursalID, ProductoNegocioID: propuesta.ProductoNegocioID,
			Origen: preciodomain.OrigenValidacionDeshecha, PropuestaOrigenID: &propuesta.ID, UsuarioID: &userID, Motivo: &motivo,
			CostoAnterior: &validacion.Costo, PrecioAnterior: &validacion.Precio, CostoNuevo: &validacion.CostoAnterior, PrecioNuevo: &validacion.PrecioAnterior}
		if !validacion.SoloReabre {
			valores := map[string]any{"costo_vigente": validacion.CostoAnterior, "precio_venta": validacion.PrecioAnterior, "margen": nil}
			if validacion.CostoAnterior > 0 && validacion.PrecioAnterior > 0 {
				valores["margen"] = preciodomain.Margen(validacion.CostoAnterior, validacion.PrecioAnterior)
			}
			if err := tx.Model(&validacion.vigente).Updates(valores).Error; err != nil {
				return err
			}
		}
		if err := tx.Model(&propuesta).Updates(map[string]any{"estado": preciodomain.EstadoPendiente, "costo_autorizado": nil, "precio_autorizado": nil,
			"margen_autorizado": nil, "autorizado_por_usuario_id": nil, "autorizado_en": nil}).Error; err != nil {
			return err
		}
		return tx.Create(&evento).Error
	})
	return propuesta, err
}

type validacionBloqueada struct {
	precioapp.Deshacer
	propuesta preciodomain.Propuesta
	vigente   preciodomain.PrecioSucursal
}

// bloquearValidacion toma los bloqueos en el mismo orden que autorizar (compra, producto, propuesta) y
// revisa si la validación todavía se puede deshacer.
func bloquearValidacion(tx *gorm.DB, businessID, proposalID uuid.UUID) (validacionBloqueada, error) {
	var v validacionBloqueada
	var compra struct {
		ID     uuid.UUID
		Estado string
	}
	if err := tx.Raw(`SELECT c.id, c.estado FROM compras_proveedor c WHERE c.negocio_id = ? AND c.id = (SELECT d.compra_id FROM compras_proveedor_detalles d
		JOIN propuestas_costo_precio p ON p.compra_detalle_id = d.id WHERE p.id = ?) FOR SHARE`, businessID, proposalID).Scan(&compra).Error; err != nil {
		return v, err
	}
	if err := tx.Exec(`SELECT id FROM producto_negocio WHERE negocio_id = ? AND id = (SELECT producto_negocio_id FROM propuestas_costo_precio WHERE id = ?) FOR NO KEY UPDATE`,
		businessID, proposalID).Error; err != nil {
		return v, err
	}
	var propuestas []preciodomain.Propuesta
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND negocio_id = ? AND estado = ?", proposalID, businessID, preciodomain.EstadoAutorizada).
		Limit(1).Find(&propuestas).Error; err != nil {
		return v, err
	}
	if len(propuestas) == 0 {
		return v, precioapp.ErrNoValidado
	}
	v.propuesta = propuestas[0]
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("sucursal_id = ? AND producto_negocio_id = ?", v.propuesta.SucursalID, v.propuesta.ProductoNegocioID).
		First(&v.vigente).Error; err != nil {
		return v, err
	}
	v.Producto = nombreProducto(tx, v.propuesta.ProductoNegocioID)
	v.Costo, v.Precio = v.vigente.CostoVigente, v.vigente.PrecioVenta
	v.CostoAnterior, v.PrecioAnterior = v.Costo, v.Precio
	var otros int64
	if err := tx.Table("propuestas_costo_precio p").Joins("JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id").
		Where("d.compra_id = ? AND p.estado = ? AND p.id <> ?", compra.ID, preciodomain.EstadoAutorizada, proposalID).Count(&otros).Error; err != nil {
		return v, err
	}
	v.OtrosValidados = int(otros)

	var eventos []preciodomain.HistorialCostoPrecioSucursal
	if err := tx.Raw(`SELECT ev.* FROM propuestas_costo_precio p `+eventoSQL+` WHERE p.id = ? AND ev.id IS NOT NULL`, proposalID).Scan(&eventos).Error; err != nil {
		return v, err
	}
	v.SoloReabre = len(eventos) == 0
	if compra.Estado != compradomain.EstadoActiva {
		v.Impedimento = "La compra está suspendida. Reactívala para deshacer sus validaciones."
		return v, nil
	}
	if v.SoloReabre {
		return v, nil
	}
	evento := eventos[0]
	if evento.PropuestaOrigenID == nil {
		v.Impedimento = "Se validó antes de que existiera «Deshacer» y no quedó registrado con certeza el costo y el precio que tenía."
		return v, nil
	}
	v.EtiquetaCambiada = evento.EtiquetaCambiadaEn != nil
	v.CostoAnterior, v.PrecioAnterior = valorDe(evento.CostoAnterior), valorDe(evento.PrecioAnterior)
	impedimento, err := cambioPosterior(tx, v.propuesta, evento)
	if err != nil {
		return v, err
	}
	if impedimento == "" && (!mismoImporte(v.Costo, valorDe(evento.CostoNuevo)) || !mismoImporte(v.Precio, valorDe(evento.PrecioNuevo))) {
		impedimento = "El costo o el precio de hoy no son los de esta validación. Regresarlos borraría ese cambio."
	}
	v.Impedimento = impedimento
	return v, nil
}

func valorDe(importe *float64) float64 {
	if importe == nil {
		return 0
	}
	return *importe
}

func mismoImporte(a, b float64) bool { return math.Abs(a-b) < 0.00005 }

// cambioPosterior describe lo primero que hay que resolver: otro cambio del producto después de esta validación,
// o una compra más vieja que se validó después sin cambiar nada porque esta le ganaba.
func cambioPosterior(tx *gorm.DB, propuesta preciodomain.Propuesta, evento preciodomain.HistorialCostoPrecioSucursal) (string, error) {
	var cambios []struct {
		Origen, Persona, Documento, Dia string
		Precio                          float64
	}
	if err := tx.Raw(`SELECT t.origen, COALESCE(`+nombrePersona+`, '') AS persona, t.documento, to_char(t.creado_en AT TIME ZONE `+infrastructure.ZonaNegocio+`, 'DD/MM/YYYY') AS dia, t.precio
		FROM (
			SELECT h.creado_en, h.origen, h.usuario_id, h.precio_nuevo AS precio, COALESCE(`+documentoSQL+`, '') AS documento FROM historial_costo_precio_sucursal h
				`+unirCompraDeEvento+`
			WHERE h.sucursal_id = @sucursal AND h.producto_negocio_id = @producto AND h.creado_en > @desde AND h.id <> @evento AND `+enVigorSQL+`
			UNION ALL
			SELECT q.autorizado_en, @sin_efecto, q.autorizado_por_usuario_id, q.precio_autorizado, `+documentoSQL+` FROM propuestas_costo_precio q
				JOIN compras_proveedor_detalles d ON d.id = q.compra_detalle_id JOIN compras_proveedor c ON c.id = d.compra_id
			WHERE q.sucursal_id = @sucursal AND q.producto_negocio_id = @producto AND q.estado = 'AUTORIZADA' AND q.id <> @propuesta AND q.autorizado_en > @validada
		) t JOIN negocios n ON n.id = @negocio LEFT JOIN usuarios u ON u.id = t.usuario_id LEFT JOIN perfil_usuarios pf ON pf.usuario_id = u.id
		ORDER BY t.creado_en DESC, t.origen LIMIT 1`,
		map[string]any{"sucursal": propuesta.SucursalID, "producto": propuesta.ProductoNegocioID, "desde": evento.CreadoEn, "evento": evento.ID, "propuesta": propuesta.ID,
			"validada": propuesta.AutorizadoEn, "negocio": propuesta.NegocioID, "sin_efecto": "SIN_EFECTO"}).Scan(&cambios).Error; err != nil || len(cambios) == 0 {
		return "", err
	}
	cambio := cambios[0]
	if cambio.Documento != "" {
		return "Después se validó este producto en " + cambio.Documento + " (" + cambio.Dia + "). Deshaz primero esa validación.", nil
	}
	autor := cambio.Persona
	if autor == "" {
		autor = "Alguien"
	}
	return autor + " cambió el precio a " + pesos(cambio.Precio) + " el " + cambio.Dia + ", después de esta validación. Regresarlo borraría ese cambio.", nil
}

func pesos(importe float64) string {
	if centavos := precioapp.ACentavos(&importe); centavos != nil {
		return "$" + centavos.Pesos()
	}
	return "$0.00"
}

// documentoSQL nombra la compra `c` como la pantalla.
const documentoSQL = `CASE c.tipo_documento WHEN 'FACTURA' THEN 'Factura ' WHEN 'TICKET' THEN 'Ticket ' ELSE '' END || c.folio_documento`

const unirCompraDeEvento = `LEFT JOIN propuestas_costo_precio q ON q.id = COALESCE(h.propuesta_origen_id, h.propuesta_id)
	LEFT JOIN compras_proveedor_detalles d ON d.id = q.compra_detalle_id LEFT JOIN compras_proveedor c ON c.id = d.compra_id`

func (r *Repository) ContarValidados(businessID, branchID uuid.UUID) (int64, error) {
	var total int64
	err := r.db.Model(&preciodomain.Propuesta{}).Where("negocio_id = ? AND sucursal_id = ? AND estado = ?", businessID, branchID, preciodomain.EstadoAutorizada).Count(&total).Error
	return total, err
}

// EstadosEtiqueta devuelve lo validado que pasa el filtro, de lo más reciente a lo más viejo.
func (r *Repository) EstadosEtiqueta(businessID, branchID uuid.UUID, filtro precioapp.FiltroValidados) ([]precioapp.EstadoEtiqueta, error) {
	condiciones := `p.negocio_id = @negocio AND p.sucursal_id = @sucursal AND p.estado = '` + preciodomain.EstadoAutorizada + `'`
	datos := map[string]any{"negocio": businessID, "sucursal": branchID}
	if filtro.ProveedorID != nil {
		condiciones += ` AND c.proveedor_id = @proveedor`
		datos["proveedor"] = *filtro.ProveedorID
	}
	dia := func(fecha *time.Time, nombre string) string {
		datos[nombre] = fecha.Format("2006-01-02")
		return `CAST(CAST(@` + nombre + ` AS date) AS timestamp)`
	}
	if filtro.Desde != nil {
		condiciones += ` AND p.autorizado_en >= ` + dia(filtro.Desde, "desde") + ` AT TIME ZONE ` + infrastructure.ZonaNegocio
	}
	if filtro.Hasta != nil {
		condiciones += ` AND p.autorizado_en < (` + dia(filtro.Hasta, "hasta") + ` + interval '1 day') AT TIME ZONE ` + infrastructure.ZonaNegocio
	}
	if texto := strings.TrimSpace(filtro.Texto); texto != "" {
		condiciones += ` AND (lower(c.folio_documento) LIKE @texto OR lower(pro.nombre) LIKE @texto OR lower(COALESCE(pr.nombre, vp.nombre) || COALESCE(' ' || pv.clave, '')) LIKE @texto
			OR lower(` + nombreProdSQL + `) LIKE @texto OR ` + codigoSQL + ` LIKE @texto)`
		datos["texto"] = "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(strings.ToLower(texto)) + "%"
	}
	estados := []precioapp.EstadoEtiqueta{}
	err := r.db.Raw(`SELECT p.id, `+etiquetaSQL+` AS etiqueta FROM propuestas_costo_precio p JOIN negocios n ON n.id = p.negocio_id `+unirValidado+`
		WHERE `+condiciones+` ORDER BY p.autorizado_en DESC, p.id`, datos).Scan(&estados).Error
	return estados, err
}

const (
	codigoSQL = `COALESCE(NULLIF(d.codigo_barras, ''), (SELECT pc.codigo FROM producto_codigos pc WHERE pc.negocio_id = pn.negocio_id
		AND (pc.producto_id = pn.producto_id OR pc.producto_variante_id = pn.producto_variante_id) ORDER BY pc.es_principal DESC, pc.creado_en LIMIT 1), '')`
	unirValidado = `JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id JOIN compras_proveedor c ON c.id = d.compra_id
		JOIN proveedores pro ON pro.id = c.proveedor_id JOIN producto_negocio pn ON pn.id = p.producto_negocio_id ` + unirProductoPN + `
		LEFT JOIN precios_sucursal ps ON ps.sucursal_id = p.sucursal_id AND ps.producto_negocio_id = p.producto_negocio_id ` + eventoSQL
)

func (r *Repository) ProveedoresValidados(businessID, branchID uuid.UUID) ([]precioapp.ProveedorValidado, error) {
	items := []precioapp.ProveedorValidado{}
	err := r.db.Raw(`SELECT id, nombre FROM proveedores WHERE id IN (SELECT c.proveedor_id FROM propuestas_costo_precio p JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id
		JOIN compras_proveedor c ON c.id = d.compra_id WHERE p.negocio_id = ? AND p.sucursal_id = ? AND p.estado = ?) ORDER BY nombre`, businessID, branchID, preciodomain.EstadoAutorizada).Scan(&items).Error
	return items, err
}

func (r *Repository) ListarValidados(businessID uuid.UUID, proposalIDs []uuid.UUID) ([]precioapp.Validado, error) {
	items := []precioapp.Validado{}
	persona := func(columna string) string {
		return `COALESCE((SELECT ` + nombrePersona + ` FROM usuarios u LEFT JOIN perfil_usuarios pf ON pf.usuario_id = u.id WHERE u.id = ` + columna + `), '')`
	}
	err := r.db.Raw(`SELECT p.id, p.producto_negocio_id, `+nombreProdSQL+` AS producto, `+codigoSQL+` AS codigo, d.venta_por, c.id AS compra_id, c.tipo_documento, c.folio_documento, pro.nombre AS proveedor,
			COALESCE(p.costo_autorizado, 0) AS costo, CASE WHEN ev.propuesta_origen_id IS NOT NULL THEN ev.costo_anterior END AS costo_anterior, COALESCE(p.precio_autorizado, 0) AS precio, CASE WHEN ev.propuesta_origen_id IS NOT NULL THEN ev.precio_anterior END AS precio_anterior, COALESCE(ps.precio_venta, 0) AS precio_vigente,
			ev.id IS NULL AS sin_efecto, ev.motivo, `+persona("p.autorizado_por_usuario_id")+` AS usuario, p.autorizado_en AS validado_en,
			ev.etiqueta_cambiada_en AS etiqueta_en, `+persona("ev.etiqueta_cambiada_por")+` AS etiqueta_por
		FROM propuestas_costo_precio p `+unirValidado+` WHERE p.negocio_id = ? AND p.id IN ?`, businessID, proposalIDs).Scan(&items).Error
	return items, err
}

// MarcarEtiquetas marca o desmarca todas o ninguna. Si alguna validación ya se deshizo, no cambia nada.
func (r *Repository) MarcarEtiquetas(businessID, userID uuid.UUID, proposalIDs []uuid.UUID, cambiada bool) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		// Bloquear las propuestas evita marcar una validación que alguien está deshaciendo.
		var validadas []uuid.UUID
		if err := tx.Model(&preciodomain.Propuesta{}).Clauses(clause.Locking{Strength: "SHARE"}).
			Where("id IN ? AND negocio_id = ? AND estado = ?", proposalIDs, businessID, preciodomain.EstadoAutorizada).Order("id").Pluck("id", &validadas).Error; err != nil {
			return err
		}
		var eventos []uuid.UUID
		if err := tx.Raw(`SELECT ev.id FROM propuestas_costo_precio p `+eventoSQL+` WHERE p.id IN ? AND `+cambioPrecioSQL, append(validadas, uuid.Nil)).Scan(&eventos).Error; err != nil {
			return err
		}
		if len(eventos) != len(proposalIDs) {
			return precioapp.ErrNoValidado
		}
		consulta := tx.Model(&preciodomain.HistorialCostoPrecioSucursal{}).Where("id IN ?", eventos)
		if cambiada {
			// Quien la marcó primero se conserva.
			return consulta.Where("etiqueta_cambiada_en IS NULL").Updates(map[string]any{"etiqueta_cambiada_en": tx.NowFunc(), "etiqueta_cambiada_por": userID}).Error
		}
		return consulta.Updates(map[string]any{"etiqueta_cambiada_en": nil, "etiqueta_cambiada_por": nil}).Error
	})
}

func (r *Repository) ListHistory(businessID, branchID, productID uuid.UUID, limit int) ([]precioapp.EventoHistorial, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	items := make([]precioapp.EventoHistorial, 0)
	err := r.db.Raw(`SELECT h.*, COALESCE(`+nombrePersona+`, '') AS usuario, COALESCE(c.tipo_documento, '') AS tipo_documento, COALESCE(c.folio_documento, '') AS folio_documento
		FROM historial_costo_precio_sucursal h `+unirCompraDeEvento+`
		LEFT JOIN usuarios u ON u.id = h.usuario_id LEFT JOIN perfil_usuarios pf ON pf.usuario_id = u.id
		WHERE h.negocio_id = ? AND h.sucursal_id = ? AND h.producto_negocio_id = ? ORDER BY h.creado_en DESC LIMIT ?`, businessID, branchID, productID, limit).Scan(&items).Error
	return items, err
}
