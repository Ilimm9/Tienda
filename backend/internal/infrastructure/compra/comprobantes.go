package compra

import (
	"context"
	"encoding/json"
	"fmt"

	compraapp "tienda/backend/internal/application/compra"
	compradomain "tienda/backend/internal/domain/compra"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func comprobantesVigentes(db *gorm.DB, compraID uuid.UUID) ([]compradomain.Comprobante, error) {
	items := make([]compradomain.Comprobante, 0)
	err := db.Where("compra_id = ? AND quitado_en IS NULL", compraID).Order("orden, creado_en").Find(&items).Error
	return items, err
}

func (r *Repository) AgregarComprobantes(ctx context.Context, negocioID, usuarioID, compraID uuid.UUID, nuevos []compradomain.Comprobante) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		purchase, err := lockPurchase(tx, negocioID, compraID)
		if err != nil {
			return err
		}
		if purchase.Estado != compradomain.EstadoActiva {
			return compradomain.ErrCompraNoActiva
		}
		vigentes, err := comprobantesVigentes(tx, compraID)
		if err != nil {
			return err
		}
		if len(vigentes)+len(nuevos) > compradomain.MaximoComprobantes {
			return compradomain.ErrDemasiadosComprobantes
		}
		orden := 0
		for _, vigente := range vigentes {
			orden = max(orden, vigente.Orden+1)
		}
		for i := range nuevos {
			nuevos[i].CompraID, nuevos[i].AgregadoPor, nuevos[i].Orden = compraID, usuarioID, orden+i
		}
		if err := tx.Create(&nuevos).Error; err != nil {
			return err
		}
		return eventoComprobantes(tx, compraID, usuarioID, compradomain.EventoComprobanteAgregado, len(vigentes), len(vigentes)+len(nuevos))
	})
}

func (r *Repository) QuitarComprobante(ctx context.Context, negocioID, usuarioID, compraID, archivoID uuid.UUID) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		purchase, err := lockPurchase(tx, negocioID, compraID)
		if err != nil {
			return err
		}
		if purchase.Estado != compradomain.EstadoActiva {
			return compradomain.ErrCompraNoActiva
		}
		vigentes, err := comprobantesVigentes(tx, compraID)
		if err != nil {
			return err
		}
		cambio := tx.Model(&compradomain.Comprobante{}).Where("compra_id = ? AND archivo_id = ? AND quitado_en IS NULL", compraID, archivoID).
			Updates(map[string]any{"quitado_en": tx.NowFunc(), "quitado_por": usuarioID})
		if cambio.Error != nil {
			return cambio.Error
		}
		if cambio.RowsAffected == 0 {
			return compradomain.ErrComprobanteNoEncontrado
		}
		return eventoComprobantes(tx, compraID, usuarioID, compradomain.EventoComprobanteQuitado, len(vigentes), len(vigentes)-1)
	})
}

func eventoComprobantes(tx *gorm.DB, compraID, usuarioID uuid.UUID, tipo string, antes, despues int) error {
	foto := func(total int) []byte {
		datos, _ := json.Marshal(map[string]int{"comprobantes": total})
		return datos
	}
	cambiados := max(antes-despues, despues-antes)
	motivo := fmt.Sprintf("%d comprobantes", cambiados)
	if cambiados == 1 {
		motivo = "1 comprobante"
	}
	return tx.Create(&compradomain.CompraProveedorEvento{CompraID: compraID, UsuarioID: usuarioID, Tipo: tipo, Motivo: &motivo, Antes: foto(antes), Despues: foto(despues)}).Error
}

func (r *Repository) TieneComprobante(ctx context.Context, negocioID, compraID, archivoID uuid.UUID) (bool, error) {
	var total int64
	err := r.db.WithContext(ctx).Table("compra_archivos ca").Joins("JOIN compras_proveedor c ON c.id = ca.compra_id").
		Where("c.negocio_id = ? AND ca.compra_id = ? AND ca.archivo_id = ? AND ca.quitado_en IS NULL", negocioID, compraID, archivoID).Count(&total).Error
	return total > 0, err
}

var _ compraapp.ComprobanteRepository = (*Repository)(nil)
