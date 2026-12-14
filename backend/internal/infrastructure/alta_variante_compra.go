package infrastructure

import (
	"errors"

	compraapp "tienda/backend/internal/application/compra"
	"tienda/backend/internal/domain"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// AltaVarianteCompra reutiliza el alta de catálogo en la transacción de recepción.
type AltaVarianteCompra struct{ Catalogo *ProductRepository }

func (a AltaVarianteCompra) CrearVarianteEnFamilia(tx *gorm.DB, in compraapp.AltaVarianteInput) (uuid.UUID, error) {
	var familia domain.FamiliaProducto
	if err := tx.Where("id=? AND negocio_id=? AND activo", in.FamiliaID, in.NegocioID).First(&familia).Error; err != nil {
		return uuid.Nil, err
	}
	var base domain.Producto
	if err := tx.Where("negocio_id=? AND familia_producto_id=? AND activo", in.NegocioID, familia.ID).First(&base).Error; err != nil {
		return uuid.Nil, err
	}
	variante := domain.CreateProductVariantInput{GenerarSKUInterno: true, PrecioVenta: in.PrecioVenta, CodigoBarras: in.CodigoBarras}
	for _, atributo := range in.Atributos {
		variante.Atributos = append(variante.Atributos, domain.ProductVariantAttributeInput(atributo))
	}
	clave, err := productVariantKey(variante.Atributos)
	if err != nil {
		return uuid.Nil, err
	}
	var repetidos int64
	if err := tx.Model(&domain.ProductoVariante{}).Where("familia_producto_id=? AND clave=?", familia.ID, clave).Count(&repetidos).Error; err != nil {
		return uuid.Nil, err
	}
	if repetidos > 0 {
		return uuid.Nil, errors.New("ya existe esa combinación de atributos en la familia")
	}
	id, err := a.Catalogo.createFamilyVariant(tx, in.NegocioID, in.SucursalID, base, familia, variante, clave, &in.ProveedorID, in.UsuarioID, 0)
	if err != nil {
		return uuid.Nil, err
	}
	// GORM escribe SKUInterno en sk_uinterno. El catálogo consulta la columna
	// histórica sku_interno. Completarla únicamente en la oferta recién creada.
	err = tx.Model(&domain.ProductoNegocio{}).Where("id=? AND negocio_id=? AND sku_interno IS NULL", id, in.NegocioID).UpdateColumn("sku_interno", gorm.Expr("sk_uinterno")).Error
	return id, err
}
