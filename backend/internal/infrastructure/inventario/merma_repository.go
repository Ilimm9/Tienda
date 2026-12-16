package inventario

import (
	inventarioapp "tienda/backend/internal/application/inventario"
	"tienda/backend/internal/domain"
	inventariodomain "tienda/backend/internal/domain/inventario"
	"tienda/backend/internal/infrastructure"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type MermaRepository struct{ db *gorm.DB }

func NewMermaRepository(db *gorm.DB) *MermaRepository { return &MermaRepository{db: db} }

// RegistrarMerma descuenta con la fila de inventario bloqueada y guarda el costo vigente de la sucursal.
func (r *MermaRepository) RegistrarMerma(comando inventarioapp.MermaComando) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		oferta := tx.Table("producto_negocio pn").Select("pn.id").Where("pn.negocio_id = ? AND pn.activo", comando.NegocioID)
		if comando.VarianteID != nil {
			oferta = oferta.Where("pn.producto_variante_id = ? AND pn.producto_variante_id IN (SELECT id FROM producto_variantes WHERE producto_id = ?)", *comando.VarianteID, comando.ProductoID)
		} else {
			oferta = oferta.Where("pn.producto_id = ?", comando.ProductoID)
		}
		var filas []domain.InventarioSucursal
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("sucursal_id = ? AND producto_negocio_id IN (?)", comando.SucursalID, oferta).Limit(1).Find(&filas).Error; err != nil {
			return err
		}
		if len(filas) == 0 {
			return inventariodomain.ErrProducto
		}
		inventario := filas[0]
		var producto struct {
			VentaPor string
			Costo    *float64
		}
		if err := tx.Raw(`SELECT COALESCE(p.venta_por, 'PIEZA') AS venta_por, NULLIF(ps.costo_vigente, 0) AS costo FROM producto_negocio pn
			LEFT JOIN productos p ON p.id = pn.producto_id
			LEFT JOIN precios_sucursal ps ON ps.producto_negocio_id = pn.id AND ps.sucursal_id = ? WHERE pn.id = ?`,
			comando.SucursalID, inventario.ProductoNegocioID).Scan(&producto).Error; err != nil {
			return err
		}
		if !domain.EsGranel(producto.VentaPor) && !comando.Cantidad.Entera() {
			return inventariodomain.ErrCantidadInvalida
		}
		anterior := domain.CantidadDeStock(inventario.StockActual)
		if comando.Cantidad > anterior {
			return &inventarioapp.ExistenciaInsuficienteError{VentaPor: producto.VentaPor, Disponible: max(anterior, 0)}
		}
		nuevo := anterior - comando.Cantidad
		if err := tx.Model(&inventario).Update("stock_actual", nuevo.Stock()).Error; err != nil {
			return err
		}
		return tx.Create(&domain.MovimientoInventario{SucursalID: comando.SucursalID, ProductoNegocioID: inventario.ProductoNegocioID, Tipo: inventariodomain.MovimientoMerma,
			Cantidad: -comando.Cantidad.Stock(), StockAnterior: anterior.Stock(), StockNuevo: nuevo.Stock(), CostoUnitario: producto.Costo,
			Motivo: &comando.Motivo, Referencia: &producto.VentaPor, UsuarioID: &comando.UsuarioID}).Error
	})
}

func (r *MermaRepository) ListarMermas(negocioID, sucursalID uuid.UUID, periodo domain.Periodo) ([]inventarioapp.Merma, error) {
	items := []inventarioapp.Merma{}
	desde, hasta, err := infrastructure.LimitesPeriodo(r.db, negocioID, periodo)
	if err != nil {
		return nil, err
	}
	err = r.db.Raw(`SELECT m.id, COALESCE(pr.nombre, vp.nombre) || COALESCE(' · ' || pv.clave, '') AS producto, COALESCE(m.referencia, 'PIEZA') AS venta_por,
			round(-m.cantidad * 1000)::bigint AS cantidad, COALESCE(m.motivo, '') AS motivo, m.creado_en,
			COALESCE(NULLIF(btrim(COALESCE(pu.nombres, '') || ' ' || COALESCE(pu.primer_apellido, '')), ''), u.correo, '') AS usuario,
			round(-m.cantidad::numeric * m.costo_unitario * 100)::bigint AS perdido
		FROM movimientos_inventario m
		JOIN producto_negocio pn ON pn.id = m.producto_negocio_id AND pn.negocio_id = ?
		LEFT JOIN productos pr ON pr.id = pn.producto_id
		LEFT JOIN producto_variantes pv ON pv.id = pn.producto_variante_id
		LEFT JOIN productos vp ON vp.id = pv.producto_id
		LEFT JOIN usuarios u ON u.id = m.usuario_id
		LEFT JOIN perfil_usuarios pu ON pu.usuario_id = u.id
		WHERE m.sucursal_id = ? AND m.tipo = ? AND m.creado_en >= ? AND m.creado_en < ?
		ORDER BY m.creado_en DESC`, negocioID, sucursalID, inventariodomain.MovimientoMerma, desde, hasta).Scan(&items).Error
	return items, err
}
