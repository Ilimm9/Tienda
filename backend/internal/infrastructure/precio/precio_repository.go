package precio

import (
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	precioapp "tienda/backend/internal/application/precio"
	"tienda/backend/internal/domain"
	preciodomain "tienda/backend/internal/domain/precio"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

// costoSQL calcula el costo final de un renglón con los datos de su compra. Es la misma cuenta que
// compradomain.CostoFinal: el costo que manda la pantalla nunca se usa.
func costoSQL(detalle, compra string) string {
	return strings.NewReplacer("{d}", detalle, "{c}", compra).Replace(`ROUND(({d}.subtotal + CASE
		WHEN {d}.impuestos_por_renglon THEN CASE WHEN {c}.ieps_incluido THEN 0 ELSE {d}.ieps END + CASE WHEN {c}.iva_incluido THEN 0 ELSE {d}.iva END
		WHEN {c}.subtotal > 0 THEN {c}.impuestos * {d}.subtotal / {c}.subtotal ELSE 0 END)
		/ NULLIF(COALESCE({d}.cantidad_milesimas / 1000.0, {d}.piezas_buenas), 0), 4)`)
}

// posteriorSQL busca otro costo del mismo producto y sucursal que le gana al del renglón `d` de la compra `c`.
// Gana la recepción más reciente; si un ticket trae el producto dos veces, gana el costo más alto.
func posteriorSQL(estado, extra string) string {
	return `EXISTS (SELECT 1 FROM propuestas_costo_precio p2 JOIN compras_proveedor_detalles d2 ON d2.id = p2.compra_detalle_id
		JOIN compras_proveedor c2 ON c2.id = d2.compra_id
		WHERE p2.sucursal_id = p.sucursal_id AND p2.producto_negocio_id = p.producto_negocio_id AND p2.id <> p.id AND p2.estado = '` + estado + `'
			AND c2.estado = 'ACTIVA' AND NOT d2.cancelado` + extra + `
			AND (c2.fecha_recepcion, c2.creado_en, ` + costoSQL("d2", "c2") + `) > (c.fecha_recepcion, c.creado_en, ` + costoSQL("d", "c") + `))`
}
func (r *Repository) ListPending(businessID, branchID uuid.UUID, filtro precioapp.FiltroPendientes) ([]precioapp.PropuestaResumen, error) {
	items := make([]precioapp.PropuestaResumen, 0)
	regla, err := r.Regla(branchID)
	if err != nil {
		return items, err
	}
	query := r.db.Table("propuestas_costo_precio p").Select(`
		p.id, p.negocio_id, p.sucursal_id, p.compra_detalle_id, p.producto_negocio_id,
		d.piezas_buenas, `+costoSQL("d", "c")+` AS costo_capturado,
		ps.costo_vigente AS costo_anterior, COALESCE(ps.precio_venta, 0) AS precio_anterior,
		p.estado, CASE WHEN `+posteriorSQL(preciodomain.EstadoAutorizada, "")+` THEN '`+precioapp.PosteriorValidada+`'
			WHEN `+posteriorSQL(preciodomain.EstadoPendiente, " AND c2.id <> c.id")+` THEN '`+precioapp.PosteriorPendiente+`'
			WHEN `+posteriorSQL(preciodomain.EstadoPendiente, " AND c2.id = c.id")+` THEN '`+precioapp.PosteriorMismoTicket+`' ELSE '' END AS posterior,
		p.costo_autorizado, p.precio_autorizado, p.margen_autorizado, p.autorizado_por_usuario_id, p.autorizado_en, p.creado_en,
		COALESCE(pr.nombre, vp.nombre) || COALESCE(' · ' || pv.clave, '') AS producto,
		c.id AS compra_id, c.tipo_documento, c.folio_documento, c.proveedor_id, pro.nombre AS proveedor,
		c.fecha_documento, c.fecha_recepcion, c.total AS total_compra, c.ieps AS compra_ieps, c.iva AS compra_iva,
		d.codigo_barras, COALESCE(u.nombre, '') AS unidad, d.cantidad_empaques, d.caja_surtida_id, d.piezas_danadas, d.piezas_faltantes, d.descuento,
		d.venta_por, COALESCE(d.cantidad_milesimas, d.piezas_buenas * 1000) AS cantidad_recibida,
		c.iva_incluido, c.ieps_incluido, d.ieps_cuota, d.impuestos_por_renglon, d.tasa_ieps, d.tasa_iva, d.producto_nuevo`).
		Joins("JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id").Joins("JOIN compras_proveedor c ON c.id = d.compra_id").
		Joins("JOIN proveedores pro ON pro.id = c.proveedor_id").Joins("LEFT JOIN unidades_medida u ON u.id = d.unidad_medida_id").
		Joins("LEFT JOIN precios_sucursal ps ON ps.sucursal_id = p.sucursal_id AND ps.producto_negocio_id = p.producto_negocio_id").
		Joins("JOIN producto_negocio pn ON pn.id = p.producto_negocio_id").Joins("LEFT JOIN productos pr ON pr.id = pn.producto_id").Joins("LEFT JOIN producto_variantes pv ON pv.id = pn.producto_variante_id").Joins("LEFT JOIN productos vp ON vp.id = pv.producto_id").
		Where("p.negocio_id = ? AND p.sucursal_id = ? AND p.estado = ?", businessID, branchID, preciodomain.EstadoPendiente)
	if filtro.ProveedorID != nil {
		query = query.Where("c.proveedor_id = ?", *filtro.ProveedorID)
	}
	if filtro.Desde != nil {
		query = query.Where("c.fecha_recepcion >= ?", filtro.Desde.Format("2006-01-02"))
	}
	if filtro.Hasta != nil {
		query = query.Where("c.fecha_recepcion <= ?", filtro.Hasta.Format("2006-01-02"))
	}
	if texto := strings.TrimSpace(filtro.Texto); texto != "" {
		like := "%" + strings.ToLower(texto) + "%"
		query = query.Where(`(lower(c.folio_documento) LIKE ? OR lower(pro.nombre) LIKE ? OR lower(COALESCE(pr.nombre, vp.nombre) || COALESCE(' ' || pv.clave, '')) LIKE ? OR COALESCE(d.codigo_barras, '') LIKE ?)`, like, like, like, like)
	}
	err = query.Order("c.fecha_recepcion DESC, c.creado_en DESC, d.creado_en ASC, p.creado_en ASC").Scan(&items).Error
	for i := range items {
		item := &items[i]
		sugerido := regla.Sugerir(item.CostoCapturado, item.CostoAnterior, item.PrecioAnterior)
		if item.Posterior == precioapp.PosteriorValidada {
			sugerido = preciodomain.Sugerido{Precio: item.PrecioAnterior}
		}
		item.PrecioSugerido, item.PrecioOpcional = sugerido.Precio, sugerido.Opcional
		item.MargenSugerido = preciodomain.Margen(item.CostoCapturado, item.PrecioSugerido)
		item.Nota = notaRenglon(*item)
	}
	return items, err
}

// Regla devuelve cómo sugiere precios la sucursal; sin configuración guardada usa la inicial.
func (r *Repository) Regla(branchID uuid.UUID) (preciodomain.Regla, error) {
	return reglaDe(r.db, branchID)
}

func reglaDe(db *gorm.DB, branchID uuid.UUID) (preciodomain.Regla, error) {
	configuracion := preciodomain.ConfiguracionInicial(branchID)
	err := db.Where("sucursal_id = ?", branchID).Take(&configuracion).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return preciodomain.ReglaInicial(), nil
	}
	return configuracion.Regla(), err
}

// GuardarRegla va en SQL: GORM cambiaría un porcentaje en 0 por el valor inicial de la columna.
func (r *Repository) GuardarRegla(branchID uuid.UUID, regla preciodomain.Regla) error {
	return r.db.Exec(`INSERT INTO configuracion_precios_sucursal (id, sucursal_id, margen_predeterminado, conservar, redondeo, aviso_costo)
		VALUES (gen_random_uuid(), ?, ?, ?, ?, ?)
		ON CONFLICT (sucursal_id) DO UPDATE SET margen_predeterminado = EXCLUDED.margen_predeterminado, conservar = EXCLUDED.conservar,
			redondeo = EXCLUDED.redondeo, aviso_costo = EXCLUDED.aviso_costo`,
		branchID, regla.MargenInicial, regla.Conservar, regla.Redondeo, regla.AvisoCosto).Error
}

// notaRenglon resume el renglón: unidad × empaques, dañadas, faltantes, descuento e impuestos.
func notaRenglon(item precioapp.PropuestaResumen) string {
	partes := []string{}
	if item.CajaSurtidaID != nil {
		piezas := "piezas"
		if item.CantidadEmpaques == 1 {
			piezas = "pieza"
		}
		partes = append(partes, fmt.Sprintf("Caja surtida · %d %s", item.CantidadEmpaques, piezas))
	} else if item.Unidad != "" {
		partes = append(partes, fmt.Sprintf("%d × %s", item.CantidadEmpaques, item.Unidad))
	}
	if domain.EsGranel(item.VentaPor) {
		partes = append(partes, item.CantidadRecibida.Texto(item.VentaPor))
	}
	if item.PiezasDanadas > 0 {
		partes = append(partes, fmt.Sprintf("%d dañadas", item.PiezasDanadas))
	}
	if item.PiezasFaltantes > 0 {
		partes = append(partes, fmt.Sprintf("%d faltantes", item.PiezasFaltantes))
	}
	if item.Descuento > 0 {
		partes = append(partes, fmt.Sprintf("descuento $%.2f", item.Descuento))
	}
	if item.ImpuestosPorRenglon {
		if item.TasaIEPS > 0 {
			partes = append(partes, "IEPS "+porcentaje(item.TasaIEPS)+incluido(item.IEPSIncluido))
		} else if item.IEPSCuota {
			partes = append(partes, "IEPS por litro en el importe")
		}
		partes = append(partes, "IVA "+porcentaje(item.TasaIVA)+incluido(item.IVAIncluido && item.TasaIVA > 0))
	} else if item.CompraIEPS > 0 || item.CompraIVA > 0 {
		partes = append(partes, "impuestos de la compra prorrateados")
	}
	return strings.Join(partes, " · ")
}

func incluido(si bool) string {
	if si {
		return " incluido"
	}
	return ""
}

func porcentaje(tasa float64) string {
	return strings.TrimSuffix(strings.TrimRight(strconv.FormatFloat(tasa*100, 'f', 2, 64), "0"), ".") + " %"
}

func (r *Repository) Authorize(businessID, userID, proposalID uuid.UUID, input precioapp.AutorizarInput) (preciodomain.Propuesta, error) {
	items, err := r.autorizar(businessID, userID, uuid.Nil, []precioapp.AutorizarRenglonInput{{PropuestaID: proposalID, AutorizarInput: input}})
	if err != nil {
		return preciodomain.Propuesta{}, err
	}
	return items[0], nil
}

// AuthorizePurchase valida varios renglones del mismo ticket en una transacción.
func (r *Repository) AuthorizePurchase(businessID, userID, purchaseID uuid.UUID, input precioapp.AutorizarCompraInput) ([]preciodomain.Propuesta, error) {
	return r.autorizar(businessID, userID, purchaseID, input.Renglones)
}

// AuthorizeSelection valida renglones de varios tickets en una transacción, en orden de recepción.
func (r *Repository) AuthorizeSelection(businessID, userID uuid.UUID, input precioapp.AutorizarCompraInput) ([]preciodomain.Propuesta, error) {
	return r.autorizar(businessID, userID, uuid.Nil, input.Renglones)
}

// porAutorizar es una propuesta pendiente con el costo calculado de su compra.
type porAutorizar struct {
	preciodomain.Propuesta
	Costo float64
}

// autorizar valida todos los renglones o ninguno. Si `purchaseID` no es nulo exige que sean de esa compra.
// Bloquea siempre en el mismo orden (compras, productos, propuestas): editar o suspender la compra espera,
// y dos validaciones del mismo producto se aplican una después de la otra.
func (r *Repository) autorizar(businessID, userID, purchaseID uuid.UUID, renglones []precioapp.AutorizarRenglonInput) ([]preciodomain.Propuesta, error) {
	if len(renglones) == 0 {
		return nil, errors.New("elige al menos un producto para validar")
	}
	entradas := make(map[uuid.UUID]precioapp.AutorizarInput, len(renglones))
	ids := make([]uuid.UUID, 0, len(renglones))
	for _, row := range renglones {
		row.Motivo = strings.TrimSpace(row.Motivo)
		if utf8.RuneCountInString(row.Motivo) > precioapp.MaxMotivo {
			return nil, precioapp.ErrMotivoLargo
		}
		if _, repetida := entradas[row.PropuestaID]; repetida || row.PrecioVenta < 0 || math.IsNaN(row.PrecioVenta) || math.IsInf(row.PrecioVenta, 0) {
			return nil, errors.New("los importes no son válidos")
		}
		entradas[row.PropuestaID] = row.AutorizarInput
		ids = append(ids, row.PropuestaID)
	}
	autorizadas := make([]preciodomain.Propuesta, 0, len(ids))
	err := r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`SELECT c.id FROM compras_proveedor c WHERE c.negocio_id = ? AND c.id IN (SELECT d.compra_id FROM compras_proveedor_detalles d
			JOIN propuestas_costo_precio p ON p.compra_detalle_id = d.id WHERE p.id IN ?) ORDER BY c.id FOR SHARE`, businessID, ids).Error; err != nil {
			return err
		}
		if err := tx.Exec(`SELECT id FROM producto_negocio WHERE negocio_id = ? AND id IN (SELECT producto_negocio_id FROM propuestas_costo_precio WHERE id IN ?)
			ORDER BY id FOR NO KEY UPDATE`, businessID, ids).Error; err != nil {
			return err
		}
		query := tx.Table("propuestas_costo_precio p").Select("p.*, "+costoSQL("d", "c")+" AS costo").
			Joins("JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id").Joins("JOIN compras_proveedor c ON c.id = d.compra_id").
			Where("p.id IN ? AND p.negocio_id = ? AND p.estado = ?", ids, businessID, preciodomain.EstadoPendiente)
		if purchaseID != uuid.Nil {
			query = query.Where("d.compra_id = ?", purchaseID)
		}
		var pendientes []porAutorizar
		if err := query.Order("c.fecha_recepcion, c.creado_en, costo, p.id").Clauses(clause.Locking{Strength: "UPDATE", Table: clause.Table{Name: "p"}}).Scan(&pendientes).Error; err != nil {
			return err
		}
		if len(pendientes) != len(ids) {
			return precioapp.ErrNoPendiente
		}
		if err := revisar(tx, pendientes, entradas); err != nil {
			return err
		}
		for _, pendiente := range pendientes {
			propuesta, err := autorizarUna(tx, userID, pendiente, entradas[pendiente.ID])
			if err != nil {
				return err
			}
			autorizadas = append(autorizadas, propuesta)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return autorizadas, nil
}

// revisar compara todos los renglones con lo vigente antes de cambiar nada, igual que la pantalla:
// así el aviso nombra a todos los productos y no solo al primero.
func revisar(tx *gorm.DB, pendientes []porAutorizar, entradas map[uuid.UUID]precioapp.AutorizarInput) error {
	reglas := map[uuid.UUID]preciodomain.Regla{}
	revision := &precioapp.ErrRevision{}
	for _, pendiente := range pendientes {
		input, costo := entradas[pendiente.ID], pendiente.Costo
		if input.Costo > 0 && math.Abs(input.Costo-costo) >= 0.00005 {
			return precioapp.ErrCostoCambiado
		}
		vigentes, superada, err := vigenteDe(tx, pendiente.Propuesta)
		if err != nil {
			return err
		}
		if superada {
			continue
		}
		regla, leida := reglas[pendiente.SucursalID]
		if !leida {
			if regla, err = reglaDe(tx, pendiente.SucursalID); err != nil {
				return err
			}
			reglas[pendiente.SucursalID] = regla
		}
		producto := precioapp.ProductoPorRevisar{PropuestaID: pendiente.ID, Costo: costo, Precio: round2(input.PrecioVenta)}
		if len(vigentes) > 0 {
			producto.CostoAnterior = &vigentes[0].CostoVigente
		}
		var problemas []string
		if producto.Precio <= 0 {
			problemas = append(problemas, precioapp.RevisarPrecioCero)
		} else if producto.Precio < costo && (!input.ConfirmarBajoCosto || input.Motivo == "") {
			problemas = append(problemas, precioapp.RevisarBajoCosto)
		}
		if !input.ConfirmarCosto && regla.PideConfirmar(costo, producto.CostoAnterior) {
			problemas = append(problemas, precioapp.RevisarCosto)
		}
		if len(problemas) == 0 {
			continue
		}
		producto.Producto = nombreProducto(tx, pendiente.ProductoNegocioID)
		for _, problema := range problemas {
			producto.Problema = problema
			revision.Productos = append(revision.Productos, producto)
		}
	}
	if len(revision.Productos) > 0 {
		return revision
	}
	return nil
}

// vigenteDe bloquea y devuelve el costo y precio vigentes del producto (vacío si no tiene) y si ya se
// validó una recepción más reciente que esta propuesta.
func vigenteDe(tx *gorm.DB, propuesta preciodomain.Propuesta) ([]preciodomain.PrecioSucursal, bool, error) {
	var vigentes []preciodomain.PrecioSucursal
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("sucursal_id = ? AND producto_negocio_id = ?", propuesta.SucursalID, propuesta.ProductoNegocioID).
		Limit(1).Find(&vigentes).Error; err != nil {
		return nil, false, err
	}
	var superada bool
	err := tx.Raw(`SELECT `+posteriorSQL(preciodomain.EstadoAutorizada, "")+` FROM propuestas_costo_precio p
		JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id JOIN compras_proveedor c ON c.id = d.compra_id WHERE p.id = ?`, propuesta.ID).Scan(&superada).Error
	return vigentes, superada && len(vigentes) > 0, err
}

// autorizarUna valida la propuesta con el costo del servidor. Si ya se validó una recepción más reciente,
// la propuesta queda autorizada pero el costo y el precio vigentes no cambian.
func autorizarUna(tx *gorm.DB, userID uuid.UUID, pendiente porAutorizar, input precioapp.AutorizarInput) (preciodomain.Propuesta, error) {
	propuesta, cost, price := pendiente.Propuesta, pendiente.Costo, round2(input.PrecioVenta)
	vigentes, superada, err := vigenteDe(tx, propuesta)
	if err != nil {
		return propuesta, err
	}
	if superada {
		price = vigentes[0].PrecioVenta
	}
	margin, now := preciodomain.Margen(cost, price), tx.NowFunc()
	if err := tx.Model(&propuesta).Updates(map[string]any{"estado": preciodomain.EstadoAutorizada, "costo_autorizado": cost, "margen_autorizado": margin, "precio_autorizado": price,
		"autorizado_por_usuario_id": userID, "autorizado_en": now}).Error; err != nil || superada {
		return propuesta, err
	}
	// Lo anterior es lo vigente en este momento, no lo que había el día de la compra.
	evento := preciodomain.HistorialCostoPrecioSucursal{NegocioID: propuesta.NegocioID, SucursalID: propuesta.SucursalID, ProductoNegocioID: propuesta.ProductoNegocioID,
		Origen: preciodomain.OrigenCompraAutorizada, CostoNuevo: &cost, PrecioNuevo: &price, PropuestaOrigenID: &propuesta.ID, UsuarioID: &userID}
	var otraVez bool
	if err := tx.Raw(`SELECT EXISTS (SELECT 1 FROM historial_costo_precio_sucursal WHERE propuesta_id = ?)`, propuesta.ID).Scan(&otraVez).Error; err != nil {
		return propuesta, err
	}
	if !otraVez {
		evento.PropuestaID = &propuesta.ID
	}
	if price < cost {
		evento.Motivo = &input.Motivo
	}
	if len(vigentes) == 0 {
		nuevo := preciodomain.PrecioSucursal{NegocioID: propuesta.NegocioID, SucursalID: propuesta.SucursalID, ProductoNegocioID: propuesta.ProductoNegocioID, CostoVigente: cost, PrecioVenta: price, Margen: &margin}
		if err := tx.Create(&nuevo).Error; err != nil {
			return propuesta, err
		}
	} else {
		costoAnterior, precioAnterior := vigentes[0].CostoVigente, vigentes[0].PrecioVenta
		evento.CostoAnterior, evento.PrecioAnterior = &costoAnterior, &precioAnterior
		if err := tx.Model(&vigentes[0]).Updates(map[string]any{"costo_vigente": cost, "precio_venta": price, "margen": margin}).Error; err != nil {
			return propuesta, err
		}
	}
	return propuesta, tx.Create(&evento).Error
}

func nombreProducto(tx *gorm.DB, productID uuid.UUID) string {
	nombre := ""
	tx.Raw(`SELECT COALESCE(pr.nombre, vp.nombre) || COALESCE(' · ' || pv.clave, '') FROM producto_negocio pn LEFT JOIN productos pr ON pr.id = pn.producto_id
		LEFT JOIN producto_variantes pv ON pv.id = pn.producto_variante_id LEFT JOIN productos vp ON vp.id = pv.producto_id WHERE pn.id = ?`, productID).Scan(&nombre)
	if nombre == "" {
		return "un producto"
	}
	return nombre
}

func (r *Repository) AdjustPrice(businessID, userID, productID uuid.UUID, input precioapp.AjustarPrecioInput) (preciodomain.HistorialCostoPrecioSucursal, error) {
	if input.SucursalID == uuid.Nil || input.PrecioVenta < 0 || math.IsNaN(input.PrecioVenta) {
		return preciodomain.HistorialCostoPrecioSucursal{}, errors.New("el precio no es válido")
	}
	motivo := strings.TrimSpace(input.Motivo)
	if motivo == "" {
		return preciodomain.HistorialCostoPrecioSucursal{}, errors.New("el motivo es obligatorio")
	}
	var event preciodomain.HistorialCostoPrecioSucursal
	err := r.db.Transaction(func(tx *gorm.DB) error {
		var current preciodomain.PrecioSucursal
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("negocio_id = ? AND sucursal_id = ? AND producto_negocio_id = ?", businessID, input.SucursalID, productID).First(&current).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("el producto no tiene precio configurado en esta sucursal")
			}
			return err
		}
		price := round2(input.PrecioVenta)
		previous := current.PrecioVenta
		values := map[string]any{"precio_venta": price}
		if current.CostoVigente > 0 {
			values["margen"] = preciodomain.Margen(current.CostoVigente, price)
		}
		if err := tx.Model(&current).Updates(values).Error; err != nil {
			return err
		}
		event = preciodomain.HistorialCostoPrecioSucursal{NegocioID: businessID, SucursalID: input.SucursalID, ProductoNegocioID: productID, Origen: preciodomain.OrigenAjustePrecioManual, PrecioAnterior: &previous, PrecioNuevo: &price, UsuarioID: &userID, Motivo: &motivo}
		return tx.Create(&event).Error
	})
	return event, err
}
func round2(v float64) float64 { return math.Round(v*100) / 100 }

// BranchesOfProposals devuelve las sucursales de las propuestas; falla si alguna no es del negocio.
func (r *Repository) BranchesOfProposals(businessID uuid.UUID, proposalIDs []uuid.UUID) ([]uuid.UUID, error) {
	var filas []struct{ ID, SucursalID uuid.UUID }
	if err := r.db.Table("propuestas_costo_precio").Select("id, sucursal_id").Where("id IN ? AND negocio_id = ?", proposalIDs, businessID).Scan(&filas).Error; err != nil {
		return nil, err
	}
	if len(filas) == 0 || len(filas) != len(proposalIDs) {
		return nil, gorm.ErrRecordNotFound
	}
	vistas, sucursales := map[uuid.UUID]bool{}, []uuid.UUID{}
	for _, fila := range filas {
		if !vistas[fila.SucursalID] {
			vistas[fila.SucursalID] = true
			sucursales = append(sucursales, fila.SucursalID)
		}
	}
	return sucursales, nil
}

func (r *Repository) BranchOfProposal(businessID, proposalID uuid.UUID) (uuid.UUID, error) {
	var ids []uuid.UUID
	err := r.db.Table("propuestas_costo_precio").
		Where("id = ? AND negocio_id = ?", proposalID, businessID).Limit(1).Pluck("sucursal_id", &ids).Error
	if err != nil {
		return uuid.Nil, err
	}
	if len(ids) == 0 {
		return uuid.Nil, gorm.ErrRecordNotFound
	}
	return ids[0], nil
}

func (r *Repository) BranchOfPurchase(businessID, purchaseID uuid.UUID) (uuid.UUID, error) {
	var ids []uuid.UUID
	err := r.db.Table("compras_proveedor").Where("id = ? AND negocio_id = ?", purchaseID, businessID).Limit(1).Pluck("sucursal_id", &ids).Error
	if err != nil {
		return uuid.Nil, err
	}
	if len(ids) == 0 {
		return uuid.Nil, gorm.ErrRecordNotFound
	}
	return ids[0], nil
}
