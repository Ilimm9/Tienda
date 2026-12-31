package plataforma

import (
	domain "tienda/backend/internal/domain/plataforma"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func Migrate(db *gorm.DB) error {
	if err := db.AutoMigrate(
		&domain.RolPlataforma{},
		&domain.RolUsuarioPlataforma{},
		&domain.AuditoriaPlataforma{},
		&domain.ActividadUsuarioDiaria{},
	); err != nil {
		return err
	}

	for _, rol := range []struct{ codigo, nombre, descripcion string }{
		{domain.RolAdminLectura, "Administrador de lectura", "Consulta global de negocios, sucursales, usuarios y métricas de actividad"},
		{domain.RolAdminCatalogo, "Administrador del catálogo", "Administra las carpetas y las imágenes del catálogo de Stockion"},
	} {
		if err := db.Where("codigo = ?", rol.codigo).Attrs(domain.RolPlataforma{
			ID: uuid.New(), Codigo: rol.codigo, Nombre: rol.nombre, Descripcion: &rol.descripcion, Activo: true,
		}).FirstOrCreate(&domain.RolPlataforma{}).Error; err != nil {
			return err
		}
	}
	return nil
}
