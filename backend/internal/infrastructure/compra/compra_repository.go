package compra

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	compraapp "tienda/backend/internal/application/compra"
	"tienda/backend/internal/domain"
	compradomain "tienda/backend/internal/domain/compra"
	preciodomain "tienda/backend/internal/domain/precio"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Repository struct {
	db   *gorm.DB
	alta compraapp.AltaVariante
}

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

func (r *Repository) List(businessID, branchID uuid.UUID) ([]compraapp.CompraResumen, error) {
	items := make([]compraapp.CompraResumen, 0)
	err := r.db.Table("compras_proveedor c").Select(`c.*, COALESCE(pro.nombre, '') AS proveedor,
		(SELECT COUNT(*) FROM compras_proveedor_detalles d WHERE d.compra_id = c.id AND NOT d.cancelado) AS productos,
		(SELECT COALESCE(SUM(d.piezas_buenas), 0) FROM compras_proveedor_detalles d WHERE d.compra_id = c.id AND NOT d.cancelado) AS piezas,
		(SELECT COUNT(*) FROM propuestas_costo_precio p JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id WHERE d.compra_id = c.id AND p.estado = ?) AS costos_pendientes,
		(SELECT COUNT(*) FROM propuestas_costo_precio p JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id WHERE d.compra_id = c.id AND p.estado = ?) AS costos_validados,
		(SELECT COUNT(*) FROM propuestas_costo_precio p JOIN compras_proveedor_detalles d ON d.id = p.compra_detalle_id WHERE d.compra_id = c.id AND p.estado = ?) AS costos_cancelados,
		(SELECT COUNT(*) FROM compra_archivos ca WHERE ca.compra_id = c.id AND ca.quitado_en IS NULL) AS comprobantes`,
		preciodomain.EstadoPendiente, preciodomain.EstadoAutorizada, preciodomain.EstadoCancelada).
		Joins("LEFT JOIN proveedores pro ON pro.id = c.proveedor_id").
		Where("c.negocio_id = ? AND c.sucursal_id = ?", businessID, branchID).Order("c.fecha_recepcion DESC, c.creado_en DESC").Scan(&items).Error
	return items, err
}
func (r *Repository) Get(businessID, id uuid.UUID) (compradomain.CompraProveedor, error) {
	var item compradomain.CompraProveedor
	err := r.db.Preload("Detalles").Where("id = ? AND negocio_id = ?", id, businessID).First(&item).Error
	return item, err
}
func (r *Repository) ListProductos(businessID, providerID uuid.UUID, sucursal ...uuid.UUID) ([]compraapp.ProductoComprable, error) {
	var branch uuid.UUID
	if len(sucursal) > 0 {
		branch = sucursal[0]
	}
	items := make([]compraapp.ProductoComprable, 0)
	err := r.db.Table("producto_negocio pn").Select(`pn.id, COALESCE(pv.familia_producto_id,p.familia_producto_id) AS familia_producto_id, f.nombre as familia_nombre, ps.costo_vigente, ps.precio_venta, ps.margen, pn.ieps_cuota, COALESCE(p.venta_por, vp.venta_por) AS venta_por, COALESCE(p.nombre, vp.nombre) || COALESCE(' · ' || pv.clave, '') AS nombre, pn.sku_interno AS sku,
 (SELECT pc.codigo FROM producto_codigos pc WHERE pc.negocio_id=pn.negocio_id AND (pc.producto_id = p.id OR pc.producto_variante_id = pv.id) ORDER BY pc.es_principal DESC LIMIT 1) AS codigo_barras,
 EXISTS (SELECT 1 FROM producto_proveedor pp WHERE pp.producto_negocio_id = pn.id AND pp.proveedor_id = ?) AS del_proveedor,
 (SELECT i.tasa FROM producto_impuestos pi JOIN impuestos i ON i.id = pi.impuesto_id WHERE pi.producto_negocio_id = pn.id AND i.tipo = 'IEPS' ORDER BY pi.creado_en DESC LIMIT 1) AS tasa_ieps,
 (SELECT i.tasa FROM producto_impuestos pi JOIN impuestos i ON i.id = pi.impuesto_id WHERE pi.producto_negocio_id = pn.id AND i.tipo = 'IVA' ORDER BY pi.creado_en DESC LIMIT 1) AS tasa_iva`, providerID).
		Joins("LEFT JOIN productos p ON p.id = pn.producto_id").Joins("LEFT JOIN producto_variantes pv ON pv.id = pn.producto_variante_id").
		Joins("LEFT JOIN productos vp ON vp.id = pv.producto_id").
		Joins("LEFT JOIN familias_producto f ON f.id=COALESCE(pv.familia_producto_id,p.familia_producto_id) AND f.negocio_id=pn.negocio_id").
		Joins("LEFT JOIN precios_sucursal ps ON ps.producto_negocio_id=pn.id AND ps.sucursal_id=? AND ps.negocio_id=pn.negocio_id", branch).
		Where("pn.negocio_id = ? AND pn.activo AND (pv.id IS NULL OR pv.activo)", businessID).
		Order("del_proveedor DESC, nombre ASC").Scan(&items).Error
	return items, err
}

func (r *Repository) Create(businessID, userID uuid.UUID, input compraapp.CrearCompraInput) (compradomain.CompraProveedor, error) {
	providerID, err := uuid.Parse(input.ProveedorID)
	if err != nil {
		return compradomain.CompraProveedor{}, errors.New("el proveedor no es válido")
	}
	branchID, err := uuid.Parse(input.SucursalID)
	if err != nil {
		return compradomain.CompraProveedor{}, errors.New("la sucursal no es válida")
	}
	folio, err := compradomain.ValidarDocumento(input.TipoDocumento, input.FolioDocumento)
	if err != nil {
		return compradomain.CompraProveedor{}, err
	}
	sinComprobante := input.TipoDocumento == compradomain.DocumentoSinComprobante
	if len(input.Detalles) == 0 {
		return compradomain.CompraProveedor{}, errors.New("al menos un producto es obligatorio")
	}
	if !validPayment(input.FormaPago) {
		return compradomain.CompraProveedor{}, errors.New("la forma de pago no es válida")
	}
	dateDocument, err := compraapp.ParseDate(input.FechaDocumento)
	if err != nil {
		return compradomain.CompraProveedor{}, errors.New("la fecha del documento no es válida")
	}
	dateReception, err := compraapp.ParseDate(input.FechaRecepcion)
	if err != nil {
		return compradomain.CompraProveedor{}, errors.New("la fecha de recepción no es válida")
	}
	var created compradomain.CompraProveedor
	err = r.db.Transaction(func(tx *gorm.DB) error {
		var provider domain.Proveedor
		if err := tx.Where("id = ? AND negocio_id = ? AND activo = TRUE", providerID, businessID).First(&provider).Error; err != nil {
			return errors.New("el proveedor no existe o está inactivo")
		}
		var branch domain.Sucursal
		if err := tx.Where("id = ? AND negocio_id = ? AND activo = TRUE", branchID, businessID).First(&branch).Error; err != nil {
			return errors.New("la sucursal no existe o está inactiva")
		}
		if sinComprobante {
			if folio, err = siguienteFolio(tx, businessID); err != nil {
				return err
			}
		}
		var count int64
		tx.Model(&compradomain.CompraProveedor{}).Where("negocio_id = ? AND proveedor_id = ? AND tipo_documento = ? AND folio_documento = ?", businessID, providerID, input.TipoDocumento, folio).Count(&count)
		if count > 0 {
			return errors.New("el documento ya está registrado para este proveedor")
		}
		details := make([]compradomain.CompraProveedorDetalle, 0, len(input.Detalles))
		subtotal := 0.0
		perRow := input.PorRenglon()
		ticket := compradomain.ImpuestosTicket{IVAIncluido: input.IVAIncluido, IEPSIncluido: input.IEPSIncluido}
		if !perRow || sinComprobante {
			ticket = compradomain.ImpuestosTicket{}
		}
		for _, row := range input.Detalles {
			detail, err := r.buildDetail(tx, businessID, providerID, row)
			if err != nil {
				return err
			}
			if perRow {
				if err := applyRates(&detail, row); err != nil {
					return err
				}
			}
			subtotal += detail.Subtotal
			details = append(details, detail)
		}
		subtotal = money(subtotal)
		ieps, iva := 0.0, 0.0
		if perRow {
			if err := compradomain.CalcularImpuestosRenglon(details, ticket, input.IEPSAjustado); err != nil {
				return err
			}
			for _, detail := range details {
				ieps += detail.IEPS
				iva += detail.IVA
			}
			ieps, iva = money(ieps), money(iva)
		} else {
			// Cliente anterior: un IEPS capturado y un IVA de la compra que se prorratean.
			if input.IEPS < 0 || math.IsNaN(input.IEPS) || math.IsInf(input.IEPS, 0) {
				return errors.New("el importe de IEPS no es válido")
			}
			if input.IncluyeIEPS {
				ieps = money(input.IEPS)
			}
			if input.IncluyeIVA {
				iva = money((subtotal + ieps) * 0.16)
			}
		}
		// Solo se suma lo que no viene ya en los importes.
		taxes := money(ticket.Sumados(compradomain.CompraProveedorDetalle{IEPS: ieps, IVA: iva}))
		if sinComprobante && taxes != 0 {
			return errSinComprobanteImpuestos
		}
		total := money(subtotal + taxes)
		if err := compradomain.ValidarTotalDocumento(input.TotalDocumento, total, true); err != nil {
			return err
		}
		var expandidos []compradomain.CompraProveedorDetalle
		for i, row := range input.Detalles {
			if len(row.Reparto) == 0 {
				expandidos = append(expandidos, details[i])
				continue
			}
			partes, err := r.expandirCaja(tx, businessID, branchID, providerID, userID, details[i], row.Reparto)
			if err != nil {
				return err
			}
			expandidos = append(expandidos, partes...)
		}
		details = expandidos
		created = compradomain.CompraProveedor{IVAIncluido: ticket.IVAIncluido, IEPSIncluido: ticket.IEPSIncluido, TotalDocumento: &total, NegocioID: businessID, ProveedorID: providerID, SucursalID: branchID, TipoDocumento: input.TipoDocumento, FolioDocumento: folio, NumeroCuenta: trimPtr(input.NumeroCuenta), FechaDocumento: dateDocument, FechaRecepcion: dateReception, FormaPago: input.FormaPago, ImportePagado: total, Subtotal: subtotal, IEPS: ieps, IVA: iva, Impuestos: taxes, Total: total, Observaciones: trimPtr(input.Observaciones), CapturadoPorUsuarioID: userID, RecibidoPorUsuarioID: userID, Detalles: details}
		if err := tx.Create(&created).Error; err != nil {
			return err
		}
		for i := range created.Detalles {
			detail := &created.Detalles[i]
			if err := r.receiveDetail(tx, created, detail, compradomain.MovimientoCompraEntrada); err != nil {
				return err
			}
			if err := r.createPriceProposal(tx, created, *detail); err != nil {
				return err
			}
			// Sin comprobante no hay tasas que aprender: se conservan las del producto.
			if detail.ImpuestosPorRenglon && !sinComprobante {
				if err := rememberRates(tx, *detail); err != nil {
					return err
				}
			}
		}
		if perRow && !sinComprobante {
			return rememberProvider(tx, providerID, ticket)
		}
		return nil
	})
	return created, err
}

// rememberProvider guarda cómo vienen los impuestos en los tickets del proveedor, para proponerlo en el siguiente.
func rememberProvider(tx *gorm.DB, providerID uuid.UUID, ticket compradomain.ImpuestosTicket) error {
	return tx.Model(&domain.Proveedor{}).Where("id = ?", providerID).
		UpdateColumns(map[string]any{"iva_incluido": ticket.IVAIncluido, "ieps_incluido": ticket.IEPSIncluido}).Error
}

var errSinComprobanteImpuestos = errors.New("una compra sin comprobante no lleva IVA ni IEPS: captura lo que pagaste como importe")

// siguienteFolio aparta el folio interno del negocio. Se pide antes de mover inventario, al crear y al editar,
// para que dos compras simultáneas esperen en el mismo orden.
func siguienteFolio(tx *gorm.DB, businessID uuid.UUID) (string, error) {
	var folio struct{ Numero int64 }
	err := tx.Raw(`INSERT INTO compra_folio_consecutivos (id, negocio_id, siguiente_numero, actualizado_en)
		VALUES (gen_random_uuid(), ?, 2, now())
		ON CONFLICT (negocio_id) DO UPDATE SET siguiente_numero = compra_folio_consecutivos.siguiente_numero + 1, actualizado_en = now()
		RETURNING siguiente_numero - 1 AS numero`, businessID).Scan(&folio).Error
	return compradomain.FormatoFolioInterno(folio.Numero), err
}

func (r *Repository) buildDetail(tx *gorm.DB, businessID, providerID uuid.UUID, row compraapp.CrearDetalleInput) (compradomain.CompraProveedorDetalle, error) {
	if row.CantidadEmpaques <= 0 || row.Descuento < 0 || row.PiezasDanadas < 0 || row.PiezasFaltantes < 0 {
		return compradomain.CompraProveedorDetalle{}, errors.New("las cantidades y costos del detalle no son válidos")
	}
	unitID, err := uuid.Parse(row.UnidadMedidaID)
	if err != nil {
		return compradomain.CompraProveedorDetalle{}, errors.New("la unidad de empaque no es válida")
	}
	var unit domain.UnidadMedida
	if err := tx.Where("id = ? AND negocio_id = ? AND activo = TRUE", unitID, businessID).First(&unit).Error; err != nil {
		return compradomain.CompraProveedorDetalle{}, errors.New("la unidad de empaque no existe o está inactiva")
	}
	if unit.Tipo != "EMPAQUE" || unit.FactorABase < 1 || math.Trunc(unit.FactorABase) != unit.FactorABase {
		return compradomain.CompraProveedorDetalle{}, errors.New("la unidad debe ser un empaque con una conversión entera a piezas")
	}
	productID, err := uuid.Parse(row.ProductoNegocioID)
	if row.ProductoNuevo && len(row.Reparto) > 0 {
		return compradomain.CompraProveedorDetalle{}, errors.New("la caja requiere un producto de catálogo")
	}
	if row.ProductoNuevo {
		// El código de barras es opcional: puede agregarse después desde Editar producto.
		if strings.TrimSpace(row.NombreProductoNuevo) == "" {
			return compradomain.CompraProveedorDetalle{}, errors.New("el producto nuevo requiere nombre")
		}
		productID, err = r.createNewProduct(tx, businessID, providerID, row.NombreProductoNuevo, row.CodigoBarrasNuevo, row.VentaPor)
		if err != nil {
			return compradomain.CompraProveedorDetalle{}, err
		}
	} else if err != nil {
		return compradomain.CompraProveedorDetalle{}, errors.New("el producto no es válido")
	}
	var product domain.ProductoNegocio
	if err := tx.Where("id = ? AND negocio_id = ? AND activo = TRUE", productID, businessID).First(&product).Error; err != nil {
		return compradomain.CompraProveedorDetalle{}, errors.New("el producto no existe o está inactivo")
	}
	if len(row.Reparto) == 0 {
		if err := linkProvider(tx, productID, providerID); err != nil {
			return compradomain.CompraProveedorDetalle{}, err
		}
	}
	// FOR SHARE: la forma de venta no puede cambiar mientras entra la mercancía.
	ventaPor := domain.VentaPorPieza
	if product.ProductoID != nil {
		if err := tx.Raw(`SELECT venta_por FROM productos WHERE id = ? FOR SHARE`, *product.ProductoID).Scan(&ventaPor).Error; err != nil {
			return compradomain.CompraProveedorDetalle{}, err
		}
	}
	piecesPerPackage := int(unit.FactorABase)
	var recibida *domain.Cantidad
	if domain.EsGranel(ventaPor) {
		if row.CantidadRecibida == nil || *row.CantidadRecibida <= 0 || *row.CantidadRecibida > maxCantidadRecibida {
			return compradomain.CompraProveedorDetalle{}, fmt.Errorf("captura cuántos %s se recibieron", domain.SimboloVenta(ventaPor))
		}
		if len(row.Reparto) > 0 || row.PiezasDanadas != 0 || row.PiezasFaltantes != 0 {
			return compradomain.CompraProveedorDetalle{}, errors.New("a granel captura solo la cantidad buena recibida, sin dañadas, faltantes ni caja surtida")
		}
		valor := *row.CantidadRecibida
		recibida, piecesPerPackage = &valor, 1
	} else if row.CantidadRecibida != nil {
		return compradomain.CompraProveedorDetalle{}, errors.New("la cantidad recibida por peso o medida es solo para productos a granel")
	}
	totalPieces := row.CantidadEmpaques * piecesPerPackage
	if totalPieces <= 0 || totalPieces/piecesPerPackage != row.CantidadEmpaques || row.PiezasDanadas >= totalPieces || row.PiezasFaltantes >= totalPieces {
		return compradomain.CompraProveedorDetalle{}, errors.New("debe recibirse al menos una pieza buena")
	}
	good := totalPieces - row.PiezasDanadas - row.PiezasFaltantes
	if good <= 0 {
		return compradomain.CompraProveedorDetalle{}, errors.New("debe recibirse al menos una pieza buena")
	}
	var expiry *time.Time
	if row.FechaCaducidad != nil && strings.TrimSpace(*row.FechaCaducidad) != "" {
		parsed, err := compraapp.ParseDate(*row.FechaCaducidad)
		if err != nil {
			return compradomain.CompraProveedorDetalle{}, errors.New("la caducidad no es válida")
		}
		expiry = &parsed
	}
	barcode := trimPtr(&row.CodigoBarrasNuevo)
	if barcode == nil {
		var existingBarcode string
		if err := tx.Table("producto_codigos").Select("codigo").Where("negocio_id = ? AND (producto_id = ? OR producto_variante_id = (SELECT producto_variante_id FROM producto_negocio WHERE id = ?))", businessID, product.ProductoID, productID).Order("es_principal DESC").Limit(1).Scan(&existingBarcode).Error; err == nil && existingBarcode != "" {
			barcode = &existingBarcode
		}
	}
	d := compradomain.CompraProveedorDetalle{ProductoNegocioID: productID, UnidadMedidaID: unitID, CodigoBarras: barcode, CantidadEmpaques: row.CantidadEmpaques, PiezasPorEmpaque: piecesPerPackage, TotalPiezas: totalPieces, PiezasDanadas: row.PiezasDanadas, PiezasFaltantes: row.PiezasFaltantes, PiezasBuenas: good, VentaPor: ventaPor, CantidadMilesimas: recibida, ImporteRenglon: row.ImporteRenglon, CostoEmpaque: row.CostoEmpaque, Descuento: row.Descuento, NumeroLote: trimPtr(row.NumeroLote), FechaCaducidad: expiry, ProductoNuevo: row.ProductoNuevo}
	err = d.CalcularImporte()
	return d, err
}

// createPriceProposal guarda el costo final de la recepción sin hacerlo vigente hasta que la sucursal lo valide.
func (r *Repository) createPriceProposal(tx *gorm.DB, purchase compradomain.CompraProveedor, detail compradomain.CompraProveedorDetalle) error {
	finalCost := compradomain.CostoFinal(purchase, detail)
	var current preciodomain.PrecioSucursal
	err := tx.Where("sucursal_id = ? AND producto_negocio_id = ?", purchase.SucursalID, detail.ProductoNegocioID).First(&current).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	var previousCost *float64
	price := 0.0
	if err == nil {
		previousCost, price = &current.CostoVigente, current.PrecioVenta
	}
	regla, err := reglaPrecios(tx, purchase.SucursalID)
	if err != nil {
		return err
	}
	suggested := regla.Sugerir(finalCost, previousCost, price).Precio
	return tx.Create(&preciodomain.Propuesta{NegocioID: purchase.NegocioID, SucursalID: purchase.SucursalID, CompraDetalleID: detail.ID, ProductoNegocioID: detail.ProductoNegocioID, PiezasBuenas: detail.PiezasBuenas, CostoCapturado: finalCost, CostoAnterior: previousCost, PrecioAnterior: price, MargenSugerido: preciodomain.Margen(finalCost, suggested), PrecioSugerido: suggested, Estado: preciodomain.EstadoPendiente}).Error
}

// reglaPrecios es la de Configuración → Precios; la inicial si la sucursal no ha guardado la suya.
func reglaPrecios(tx *gorm.DB, branchID uuid.UUID) (preciodomain.Regla, error) {
	configuracion := preciodomain.ConfiguracionInicial(branchID)
	err := tx.Where("sucursal_id = ?", branchID).Take(&configuracion).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return preciodomain.ReglaInicial(), nil
	}
	return configuracion.Regla(), err
}

// receiveDetail suma las piezas buenas, crea el lote si hay datos de lote y agrega el movimiento del tipo dado.
func (r *Repository) receiveDetail(tx *gorm.DB, purchase compradomain.CompraProveedor, detail *compradomain.CompraProveedorDetalle, tipo string) error {
	finalCost := compradomain.CostoFinal(purchase, *detail)
	var inventory domain.InventarioSucursal
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("sucursal_id = ? AND producto_negocio_id = ?", purchase.SucursalID, detail.ProductoNegocioID).First(&inventory).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		inventory = domain.InventarioSucursal{SucursalID: purchase.SucursalID, ProductoNegocioID: detail.ProductoNegocioID}
		if err := tx.Create(&inventory).Error; err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	old := inventory.StockActual
	if err := mismaMedida(tx, *detail); err != nil {
		return err
	}
	entrada := detail.Entrada()
	next := (domain.CantidadDeStock(old) + entrada).Stock()
	if err := tx.Model(&inventory).Update("stock_actual", next).Error; err != nil {
		return err
	}
	var lotID *uuid.UUID
	if detail.NumeroLote != nil || detail.FechaCaducidad != nil {
		lot := domain.Lote{SucursalID: purchase.SucursalID, ProductoNegocioID: detail.ProductoNegocioID, ProveedorID: &purchase.ProveedorID, NumeroLote: detail.NumeroLote, CantidadInicial: entrada.Stock(), CantidadActual: entrada.Stock(), CostoUnitario: &finalCost, FechaCaducidad: detail.FechaCaducidad, FechaRecepcion: purchase.FechaRecepcion, Activo: true}
		if err := tx.Create(&lot).Error; err != nil {
			return err
		}
		lotID = &lot.ID
		detail.LoteID = lotID
		if err := tx.Model(&compradomain.CompraProveedorDetalle{}).Where("id = ?", detail.ID).Update("lote_id", lot.ID).Error; err != nil {
			return err
		}
	}
	return tx.Create(&domain.MovimientoInventario{SucursalID: purchase.SucursalID, ProductoNegocioID: detail.ProductoNegocioID, LoteID: lotID, Tipo: tipo, Cantidad: entrada.Stock(), StockAnterior: old, StockNuevo: next, CostoUnitario: &finalCost, Referencia: &purchase.FolioDocumento, UsuarioID: &purchase.RecibidoPorUsuarioID}).Error
}

// maxCantidadRecibida evita capturas absurdas en un renglón a granel.
const maxCantidadRecibida = 1_000_000 * domain.UnaUnidad

// mismaMedida impide sumar o restar piezas a un producto que ya se vende por kilo, o al revés.
func mismaMedida(tx *gorm.DB, detail compradomain.CompraProveedorDetalle) error {
	var actual string
	if err := tx.Raw(`SELECT COALESCE(p.venta_por, 'PIEZA') FROM producto_negocio pn LEFT JOIN productos p ON p.id = pn.producto_id WHERE pn.id = ?`,
		detail.ProductoNegocioID).Scan(&actual).Error; err != nil {
		return err
	}
	comprado := detail.VentaPor
	if comprado == "" {
		comprado = domain.VentaPorPieza
	}
	if actual != comprado {
		return fmt.Errorf("%s ya se vende con otra medida; no se puede cambiar el inventario de esta compra", productName(tx, detail.ProductoNegocioID))
	}
	return nil
}

func (r *Repository) createNewProduct(tx *gorm.DB, businessID, providerID uuid.UUID, name, barcode, ventaPor string) (uuid.UUID, error) {
	ventaPor, err := domain.NormalizarVentaPor(ventaPor)
	if err != nil {
		return uuid.Nil, err
	}
	barcode = strings.TrimSpace(barcode)
	if barcode != "" {
		var existing int64
		if err := tx.Model(&domain.ProductoCodigo{}).Where("negocio_id = ? AND codigo = ?", businessID, barcode).Count(&existing).Error; err != nil {
			return uuid.Nil, err
		}
		if existing > 0 {
			return uuid.Nil, errors.New("el código de barras ya está registrado")
		}
	}
	p := domain.Producto{NegocioID: businessID, Nombre: strings.TrimSpace(name), VentaPor: ventaPor, Activo: true}
	if err := tx.Create(&p).Error; err != nil {
		return uuid.Nil, err
	}
	sku := fmt.Sprintf("COMP-%s", strings.ToUpper(uuid.NewString()[:8]))
	pn := domain.ProductoNegocio{NegocioID: businessID, ProductoID: &p.ID, SKUInterno: &sku, PrecioIncluyeImpuestos: true, Activo: true}
	if err := tx.Create(&pn).Error; err != nil {
		return uuid.Nil, err
	}
	if barcode != "" {
		if err := tx.Create(&domain.ProductoCodigo{NegocioID: businessID, ProductoID: &p.ID, Tipo: "GTIN", Codigo: barcode, EsPrincipal: true}).Error; err != nil {
			return uuid.Nil, err
		}
	}
	if err := tx.Create(&domain.ProductoProveedor{ProductoNegocioID: pn.ID, ProveedorID: providerID, EsPrincipal: true}).Error; err != nil {
		return uuid.Nil, err
	}
	return pn.ID, nil
}

// linkProvider liga el producto al proveedor de la compra si aún no lo estaba.
// Solo queda como principal cuando el producto no tiene otro principal.
func linkProvider(tx *gorm.DB, productID, providerID uuid.UUID) error {
	// Bloquea el producto para que dos compras simultáneas no elijan dos principales.
	var product domain.ProductoNegocio
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").Where("id = ?", productID).First(&product).Error; err != nil {
		return err
	}
	var linked int64
	if err := tx.Model(&domain.ProductoProveedor{}).Where("producto_negocio_id = ? AND proveedor_id = ?", productID, providerID).Count(&linked).Error; err != nil {
		return err
	}
	if linked > 0 {
		return nil
	}
	var principal int64
	if err := tx.Model(&domain.ProductoProveedor{}).Where("producto_negocio_id = ? AND es_principal", productID).Count(&principal).Error; err != nil {
		return err
	}
	return tx.Create(&domain.ProductoProveedor{ProductoNegocioID: productID, ProveedorID: providerID, EsPrincipal: principal == 0}).Error
}

// applyRates valida y copia las tasas del renglón; lo que falte vale 0.
func applyRates(detail *compradomain.CompraProveedorDetalle, row compraapp.CrearDetalleInput) error {
	ieps, iva := 0.0, 0.0
	if row.TasaIEPS != nil {
		ieps = *row.TasaIEPS
	}
	if row.TasaIVA != nil {
		iva = *row.TasaIVA
	}
	if !compradomain.TasaValida(compradomain.ImpuestoIEPS, ieps) {
		return errors.New("la tasa de IEPS no es válida")
	}
	if !compradomain.TasaValida(compradomain.ImpuestoIVA, iva) {
		return errors.New("la tasa de IVA no es válida")
	}
	if row.IEPSCuota && ieps != 0 {
		return errors.New("un refresco con IEPS por litro no lleva tasa: ya va en el importe")
	}
	detail.ImpuestosPorRenglon, detail.TasaIEPS, detail.TasaIVA, detail.IEPSCuota = true, ieps, iva, row.IEPSCuota
	return nil
}

// rememberRates guarda en `producto_impuestos` las tasas usadas: un renglón de IVA y uno de IEPS por producto.
// Si ya existe el del tipo se actualiza su impuesto; nunca se borran renglones.
func rememberRates(tx *gorm.DB, detail compradomain.CompraProveedorDetalle) error {
	if err := tx.Model(&domain.ProductoNegocio{}).Where("id = ? AND ieps_cuota <> ?", detail.ProductoNegocioID, detail.IEPSCuota).
		UpdateColumn("ieps_cuota", detail.IEPSCuota).Error; err != nil {
		return err
	}
	for _, item := range []struct {
		tipo string
		tasa float64
	}{{compradomain.ImpuestoIEPS, detail.TasaIEPS}, {compradomain.ImpuestoIVA, detail.TasaIVA}} {
		var tax domain.Impuesto
		if err := tx.Where("tipo = ? AND tasa = ? AND activo = TRUE", item.tipo, item.tasa).Order("creado_en ASC").First(&tax).Error; err != nil {
			return fmt.Errorf("no se encontró la tasa %s en el catálogo: %w", item.tipo, err)
		}
		var existing []domain.ProductoImpuesto
		if err := tx.Table("producto_impuestos pi").Select("pi.*").Joins("JOIN impuestos i ON i.id = pi.impuesto_id").
			Where("pi.producto_negocio_id = ? AND i.tipo = ?", detail.ProductoNegocioID, item.tipo).Order("pi.creado_en DESC").Scan(&existing).Error; err != nil {
			return err
		}
		if len(existing) == 0 {
			if err := tx.Create(&domain.ProductoImpuesto{ProductoNegocioID: detail.ProductoNegocioID, ImpuestoID: tax.ID}).Error; err != nil {
				return err
			}
			continue
		}
		if existing[0].ImpuestoID == tax.ID {
			continue
		}
		if err := tx.Model(&domain.ProductoImpuesto{}).Where("id = ?", existing[0].ID).Update("impuesto_id", tax.ID).Error; err != nil {
			return err
		}
	}
	return nil
}

func validPayment(value string) bool {
	for _, item := range []string{"EFECTIVO", "TRANSFERENCIA", "TARJETA", "CREDITO", "OTRO"} {
		if value == item {
			return true
		}
	}
	return false
}
func trimPtr(value *string) *string {
	if value == nil {
		return nil
	}
	text := strings.TrimSpace(*value)
	if text == "" {
		return nil
	}
	return &text
}
func money(value float64) float64 { return math.Round(value*100) / 100 }
