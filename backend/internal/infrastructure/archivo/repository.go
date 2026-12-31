package archivo

import (
	"context"
	"time"

	aplicacion "tienda/backend/internal/application/archivo"
	dominio "tienda/backend/internal/domain/archivo"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

func (r *Repository) Crear(ctx context.Context, archivos []dominio.Archivo) error {
	return r.db.WithContext(ctx).Create(&archivos).Error
}

// ContarPendientes no incluye el catálogo: una carga masiva interrumpida no debe frenar fotos ni tickets.
func (r *Repository) ContarPendientes(ctx context.Context, usuarioID uuid.UUID, desde time.Time) (int64, error) {
	var total int64
	err := r.db.WithContext(ctx).Model(&dominio.Archivo{}).Where("negocio_id IS NOT NULL AND subido_por = ? AND estado = ? AND creado_en >= ?", usuarioID, dominio.EstadoPendiente, desde).Count(&total).Error
	return total, err
}

func delNegocio(tx *gorm.DB, negocioID *uuid.UUID) *gorm.DB {
	if negocioID == nil {
		return tx.Where("negocio_id IS NULL")
	}
	return tx.Where("negocio_id = ?", *negocioID)
}

func (r *Repository) PorGrupo(ctx context.Context, negocioID *uuid.UUID, clase dominio.Clase, grupoID uuid.UUID) ([]dominio.Archivo, error) {
	var archivos []dominio.Archivo
	err := delNegocio(r.db.WithContext(ctx), negocioID).Where("grupo_id = ? AND clase = ?", grupoID, clase).Order("medida DESC").Find(&archivos).Error
	return archivos, err
}

// Guardar no toca `vinculado_en`: ese dato solo cambia con Vincular y Desvincular.
func (r *Repository) Guardar(ctx context.Context, archivo *dominio.Archivo) error {
	return r.db.WithContext(ctx).Model(archivo).Select("estado", "clave", "tamano", "huella", "actualizado_en").Updates(archivo).Error
}

func (r *Repository) Vincular(ctx context.Context, dueno aplicacion.Propietario, clase dominio.Clase, grupos []uuid.UUID, en time.Time) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for _, grupo := range grupos {
			cambio := delNegocio(tx.Model(&dominio.Archivo{}), dueno.NegocioID).
				Where("grupo_id = ? AND clase = ? AND subido_por = ? AND estado = ? AND vinculado_en IS NULL", grupo, clase, dueno.UsuarioID, dominio.EstadoListo).
				Update("vinculado_en", en)
			if cambio.Error != nil {
				return cambio.Error
			}
			if cambio.RowsAffected == 0 {
				return aplicacion.ErrNoEncontrado
			}
		}
		return nil
	})
}

func (r *Repository) Desvincular(ctx context.Context, grupos []uuid.UUID) error {
	if len(grupos) == 0 {
		return nil
	}
	return r.db.WithContext(ctx).Model(&dominio.Archivo{}).Where("grupo_id IN ? AND estado = ?", grupos, dominio.EstadoListo).Update("vinculado_en", nil).Error
}

func (r *Repository) Retirar(ctx context.Context, clase dominio.Clase, negocioID *uuid.UUID, grupos []uuid.UUID, en time.Time) error {
	return delNegocio(r.db.WithContext(ctx).Model(&dominio.Archivo{}), negocioID).Where("grupo_id IN ? AND clase = ? AND estado = ?", grupos, clase, dominio.EstadoListo).
		Updates(map[string]any{"estado": dominio.EstadoRetirado, "retirado_en": en}).Error
}

func (r *Repository) PendientesAntesDe(ctx context.Context, limite time.Time, maximo int) ([]dominio.Archivo, error) {
	var archivos []dominio.Archivo
	err := r.db.WithContext(ctx).Where("estado = ? AND creado_en < ?", dominio.EstadoPendiente, limite).Order("creado_en").Limit(maximo).Find(&archivos).Error
	return archivos, err
}

func (r *Repository) RetirarSinVincular(ctx context.Context, limite, retiradoEn time.Time) error {
	return r.db.WithContext(ctx).Model(&dominio.Archivo{}).Where("estado = ? AND vinculado_en IS NULL AND creado_en < ?", dominio.EstadoListo, limite).
		Updates(map[string]any{"estado": dominio.EstadoRetirado, "retirado_en": retiradoEn}).Error
}

func (r *Repository) RetiradosAntesDe(ctx context.Context, limite time.Time, maximo int) ([]dominio.Archivo, error) {
	var archivos []dominio.Archivo
	err := r.db.WithContext(ctx).Where("estado = ? AND retirado_en <= ?", dominio.EstadoRetirado, limite).Order("retirado_en").Limit(maximo).Find(&archivos).Error
	return archivos, err
}

var _ aplicacion.Repository = (*Repository)(nil)
