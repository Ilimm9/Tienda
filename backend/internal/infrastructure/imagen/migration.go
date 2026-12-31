package imagen

import "gorm.io/gorm"

// Migrate agrega los índices que GORM no expresa: un nombre por carpeta, sin distinguir mayúsculas.
func Migrate(db *gorm.DB) error {
	return db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_catalogo_carpetas_nombre
		ON catalogo_carpetas (COALESCE(padre_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nombre))`).Error
}
