package compra

import (
	"errors"
	"sort"
	"strings"

	compraapp "tienda/backend/internal/application/compra"
	"tienda/backend/internal/domain"
	cd "tienda/backend/internal/domain/compra"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func (r *Repository) ConAltaVariante(alta compraapp.AltaVariante) *Repository {
	r.alta = alta
	return r
}

func (r *Repository) CodigoOcupado(negocio uuid.UUID, codigo string) (bool, error) {
	var n int64
	err := r.db.Model(&domain.ProductoCodigo{}).Where("negocio_id=? AND codigo=?", negocio, codigo).Count(&n).Error
	return n > 0, err
}

func (r *Repository) Variantes(negocio, sucursal, familia uuid.UUID) (compraapp.FamiliaVariantes, error) {
	return leerVariantes(r.db, negocio, sucursal, familia)
}

func leerVariantes(tx *gorm.DB, negocio, sucursal, familia uuid.UUID) (compraapp.FamiliaVariantes, error) {
	res := compraapp.FamiliaVariantes{Atributos: []string{}, Variantes: []compraapp.Variante{}}
	if err := tx.Table("familias_producto").Select("id,nombre").Where("id=? AND negocio_id=? AND activo", familia, negocio).Take(&res.Familia).Error; err != nil {
		return res, err
	}
	err := tx.Table("producto_negocio pn").Select(`pn.id AS producto_negocio_id, ps.costo_vigente, ps.precio_venta,
 (SELECT codigo FROM producto_codigos WHERE negocio_id=pn.negocio_id AND producto_variante_id=pv.id ORDER BY es_principal DESC LIMIT 1) AS codigo_barras`).
		Joins("JOIN producto_variantes pv ON pv.id=pn.producto_variante_id AND pv.activo").
		Joins("JOIN productos p ON p.id=pv.producto_id AND p.negocio_id=pn.negocio_id AND p.activo").
		Joins("LEFT JOIN precios_sucursal ps ON ps.producto_negocio_id=pn.id AND ps.sucursal_id=? AND ps.negocio_id=pn.negocio_id", sucursal).
		Where("pn.negocio_id=? AND pn.activo AND pv.familia_producto_id=?", negocio, familia).Order("pv.creado_en,pn.id").Scan(&res.Variantes).Error
	if err != nil || len(res.Variantes) == 0 {
		return res, err
	}
	ids := make([]uuid.UUID, len(res.Variantes))
	for i, v := range res.Variantes {
		ids[i] = v.ProductoNegocioID
	}
	var attrs []struct {
		ID            uuid.UUID
		Nombre, Valor string
	}
	if err := tx.Table("producto_negocio pn").Select("pn.id,a.nombre,a.valor").Joins("JOIN producto_variante_atributos a ON a.producto_variante_id=pn.producto_variante_id").Where("pn.id IN ?", ids).Order("a.nombre").Scan(&attrs).Error; err != nil {
		return res, err
	}
	nombres := map[string]bool{}
	porID := map[uuid.UUID][]compraapp.AtributoInput{}
	for _, a := range attrs {
		nombre := strings.ToLower(strings.TrimSpace(a.Nombre))
		if !nombres[nombre] {
			res.Atributos = append(res.Atributos, a.Nombre)
			nombres[nombre] = true
		}
		porID[a.ID] = append(porID[a.ID], compraapp.AtributoInput{Nombre: a.Nombre, Valor: a.Valor})
	}
	precios := map[float64]int{}
	for i := range res.Variantes {
		v := &res.Variantes[i]
		v.Atributos = porID[v.ProductoNegocioID]
		v.Nombre = res.Familia.Nombre
		for _, a := range v.Atributos {
			v.Nombre += " · " + a.Nombre + ": " + a.Valor
		}
		if v.PrecioVenta != nil {
			precio := *v.PrecioVenta
			precios[precio]++
			if precios[precio] > precios[res.PrecioReferencia] || precios[precio] == precios[res.PrecioReferencia] && precio < res.PrecioReferencia {
				res.PrecioReferencia = precio
			}
		}
	}
	return res, nil
}

func (r *Repository) expandirCaja(tx *gorm.DB, negocio, sucursal, proveedor, usuario uuid.UUID, caja cd.CompraProveedorDetalle, reparto []compraapp.RepartoInput) ([]cd.CompraProveedorDetalle, error) {
	var familia uuid.UUID
	if err := tx.Table("producto_negocio pn").Select("COALESCE(pv.familia_producto_id,p.familia_producto_id)").
		Joins("LEFT JOIN producto_variantes pv ON pv.id=pn.producto_variante_id").
		Joins("JOIN productos p ON p.id=COALESCE(pv.producto_id,pn.producto_id) AND p.activo AND p.negocio_id=pn.negocio_id").
		Where("pn.negocio_id=? AND pn.id=? AND pn.activo AND (pv.id IS NULL OR pv.activo)", negocio, caja.ProductoNegocioID).Row().Scan(&familia); err != nil || familia == uuid.Nil {
		return nil, errors.New("elige un producto de una familia activa para la caja surtida")
	}
	datos, err := leerVariantes(tx, negocio, sucursal, familia)
	if err != nil {
		return nil, err
	}
	catalogo := cd.FamiliaCaja{Atributos: datos.Atributos, Activas: map[string][]cd.Atributo{}, CodigosOcupados: map[string]bool{}}
	variantes := map[string]compraapp.Variante{}
	for _, v := range datos.Variantes {
		id := v.ProductoNegocioID.String()
		catalogo.Activas[id] = v.Atributos
		variantes[id] = v
	}
	var codigos []string
	for _, r := range reparto {
		if v := r.VarianteNueva; v != nil && r.Piezas > 0 && v.CodigoBarras != nil {
			codigos = append(codigos, strings.TrimSpace(*v.CodigoBarras))
		}
	}
	if len(codigos) > 0 {
		var ocupados []string
		if err := tx.Model(&domain.ProductoCodigo{}).Where("negocio_id=? AND codigo IN ?", negocio, codigos).Pluck("codigo", &ocupados).Error; err != nil {
			return nil, err
		}
		for _, c := range ocupados {
			catalogo.CodigosOcupados[c] = true
		}
	}
	partes, err := cd.RepartirCaja(caja, catalogo, reparto)
	if err != nil {
		return nil, err
	}
	grupo := uuid.New()
	detalles := make([]cd.CompraProveedorDetalle, len(partes))
	// Los impuestos ya se calcularon una vez por renglón del ticket. Repartir
	// los acumulados redondeados conserva cada centavo, aun en cajas pequeñas.
	acumulado, ieps, iva := 0.0, 0.0, 0.0
	for i, p := range partes {
		v := variantes[p.ProductoNegocioID]
		d := caja
		d.ProductoNegocioID, d.CodigoBarras = v.ProductoNegocioID, v.CodigoBarras
		if nueva := p.VarianteNueva; nueva != nil {
			if r.alta == nil {
				return nil, errors.New("alta de variantes no disponible")
			}
			d.ProductoNegocioID, err = r.alta.CrearVarianteEnFamilia(tx, compraapp.AltaVarianteInput{NegocioID: negocio, SucursalID: sucursal, ProveedorID: proveedor, UsuarioID: usuario, FamiliaID: familia, VarianteNuevaInput: *nueva})
			if err != nil {
				return nil, err
			}
			d.ProductoNuevo, d.CodigoBarras = true, trimPtr(nueva.CodigoBarras)
		} else if err := linkProvider(tx, d.ProductoNegocioID, proveedor); err != nil {
			return nil, err
		}
		d.CajaSurtidaID, d.CajaEmpaques, d.CajaPiezasPorEmpaque, d.CajaSubtotal = &grupo, &caja.CantidadEmpaques, &caja.PiezasPorEmpaque, &caja.Subtotal
		d.CantidadEmpaques, d.PiezasPorEmpaque, d.TotalPiezas, d.PiezasBuenas = p.Piezas, 1, p.Piezas, p.Piezas
		d.ImporteRenglon, d.Subtotal, d.Descuento = &p.Subtotal, p.Subtotal, 0
		d.CostoPieza, d.CostoEmpaque = p.CostoPieza, money(p.CostoPieza)
		acumulado = money(acumulado + p.Subtotal)
		iepsHasta, ivaHasta := money(caja.IEPS*acumulado/caja.Subtotal), money(caja.IVA*acumulado/caja.Subtotal)
		d.IEPS, d.IVA = money(iepsHasta-ieps), money(ivaHasta-iva)
		ieps, iva = iepsHasta, ivaHasta
		detalles[i] = d
	}
	return detalles, nil
}

// Agrupar las variantes contiguas aun si la base devuelve filas con la misma fecha.
func agruparCajas(filas []cd.CompraProveedorDetalle) {
	orden := map[uuid.UUID]int{}
	for i, d := range filas {
		if d.CajaSurtidaID != nil {
			if _, ok := orden[*d.CajaSurtidaID]; !ok {
				orden[*d.CajaSurtidaID] = i
			}
		}
	}
	if len(orden) == 0 {
		return
	}
	posicion := map[uuid.UUID]int{}
	for i, d := range filas {
		posicion[d.ID] = i
		if d.CajaSurtidaID != nil {
			posicion[d.ID] = orden[*d.CajaSurtidaID]
		}
	}
	sort.SliceStable(filas, func(i, j int) bool { return posicion[filas[i].ID] < posicion[filas[j].ID] })
}
