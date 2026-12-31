// Package imagen define el catálogo de imágenes de Stockion y sus carpetas.
package imagen

import (
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	EstadoPorRevisar = "POR_REVISAR"
	EstadoPublicada  = "PUBLICADA"
	EstadoArchivada  = "ARCHIVADA"
)

var (
	ErrCarpetaNombre     = errors.New("escribe un nombre de carpeta de hasta 120 caracteres")
	ErrCarpetaRepetida   = errors.New("ya existe una carpeta con ese nombre en este lugar")
	ErrCarpetaNoExiste   = errors.New("la carpeta no existe")
	ErrCarpetaCiclo      = errors.New("una carpeta no puede moverse dentro de sí misma")
	ErrCarpetaConDatos   = errors.New("la carpeta tiene contenido; muévelo antes de eliminarla")
	ErrCarpetaProfunda   = errors.New("se admiten hasta 8 niveles de carpetas")
	ErrImagenNoExiste    = errors.New("la imagen no existe")
	ErrEstadoInvalido    = errors.New("el estado no es válido")
	ErrNombreBase        = errors.New("el nombre del archivo no es válido")
	ErrCodigoInvalido    = errors.New("cada código debe tener entre 8 y 14 dígitos")
	ErrDescripcionLarga  = errors.New("la descripción admite hasta 255 caracteres")
	ErrSinSeleccion      = errors.New("elige al menos una imagen")
	ErrSeleccionExcesiva = errors.New("elige hasta 1,000 imágenes a la vez")
)

// ErrCodigoOcupado dice qué código ya pertenece a otra imagen.
type ErrCodigoOcupado struct{ Codigo, Descripcion string }

func (e ErrCodigoOcupado) Error() string {
	return "el código " + e.Codigo + " ya está en «" + e.Descripcion + "»"
}

const NivelesMaximos = 8

// Carpeta solo existe en la base: mover imágenes no cambia sus direcciones.
type Carpeta struct {
	ID            uuid.UUID  `gorm:"type:uuid;primaryKey" json:"id"`
	Nombre        string     `gorm:"type:varchar(120);not null" json:"nombre"`
	PadreID       *uuid.UUID `gorm:"type:uuid;index" json:"padre_id"`
	CreadoEn      time.Time  `gorm:"autoCreateTime" json:"-"`
	ActualizadoEn time.Time  `gorm:"autoUpdateTime" json:"-"`
}

func (Carpeta) TableName() string { return "catalogo_carpetas" }
func (c *Carpeta) BeforeCreate(*gorm.DB) error {
	if c.ID == uuid.Nil {
		c.ID = uuid.New()
	}
	return nil
}

// Imagen es un dibujo del catálogo en tres tamaños. NombreBase identifica al producto entre cargas.
type Imagen struct {
	ID          uuid.UUID  `gorm:"type:uuid;primaryKey"`
	CarpetaID   *uuid.UUID `gorm:"type:uuid;index"`
	NombreBase  string     `gorm:"type:varchar(180);not null;uniqueIndex"`
	Descripcion string     `gorm:"type:varchar(255);not null"`
	Contenido   *float64   `gorm:"type:numeric(12,3)"`
	Unidad      *string    `gorm:"type:varchar(20)"`
	Envase      *string    `gorm:"type:varchar(40)"`
	Retornable  bool       `gorm:"not null;default:false"`
	Estado      string     `gorm:"type:varchar(20);not null;index"`
	// GrupoID apunta a los archivos de la versión vigente.
	GrupoID      uuid.UUID `gorm:"type:uuid;not null;index"`
	ClaveGrande  string    `gorm:"type:varchar(255);not null"`
	ClaveMediana string    `gorm:"type:varchar(255);not null"`
	ClaveChica   string    `gorm:"type:varchar(255);not null"`
	// Huella es del tamaño grande y detecta repetidas; HuellaVersion cubre los tres y detecta cambios.
	Huella        string    `gorm:"type:varchar(64);not null;index"`
	HuellaVersion string    `gorm:"type:varchar(200);not null"`
	SubidaPor     uuid.UUID `gorm:"type:uuid;not null"`
	CreadoEn      time.Time `gorm:"autoCreateTime"`
	ActualizadoEn time.Time `gorm:"autoUpdateTime"`
	Codigos       []Codigo  `gorm:"foreignKey:ImagenID"`
}

func (Imagen) TableName() string { return "catalogo_imagenes" }
func (i *Imagen) BeforeCreate(*gorm.DB) error {
	if i.ID == uuid.Nil {
		i.ID = uuid.New()
	}
	return nil
}

// Codigo liga un código de barras con una sola imagen.
type Codigo struct {
	Codigo   string    `gorm:"type:varchar(14);primaryKey"`
	ImagenID uuid.UUID `gorm:"type:uuid;not null;index"`
	CreadoEn time.Time `gorm:"autoCreateTime"`
}

func (Codigo) TableName() string { return "catalogo_imagen_codigos" }

var (
	patronCodigo = regexp.MustCompile(`^\d{8,14}$`)
	patronNombre = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
)

func CodigoValido(codigo string) bool { return patronCodigo.MatchString(codigo) }

// NombreBaseValido acepta minúsculas, números y guiones, como los produce el catálogo.
func NombreBaseValido(nombre string) bool {
	return len(nombre) <= 180 && patronNombre.MatchString(nombre)
}

// LimpiarCodigos quita espacios y repetidos, y conserva los ceros iniciales.
func LimpiarCodigos(codigos []string) ([]string, error) {
	limpios := make([]string, 0, len(codigos))
	vistos := map[string]bool{}
	for _, codigo := range codigos {
		codigo = strings.TrimSpace(codigo)
		if codigo == "" || vistos[codigo] {
			continue
		}
		if !CodigoValido(codigo) {
			return nil, ErrCodigoInvalido
		}
		vistos[codigo] = true
		limpios = append(limpios, codigo)
	}
	return limpios, nil
}

// CodigosEquivalentes devuelve las formas en que un lector puede entregar el mismo código:
// un UPC de 12 dígitos y el EAN-13 que le antepone un cero son el mismo producto.
func CodigosEquivalentes(codigo string) []string {
	switch {
	case len(codigo) == 12:
		return []string{codigo, "0" + codigo}
	case len(codigo) == 13 && codigo[0] == '0':
		return []string{codigo, codigo[1:]}
	}
	return []string{codigo}
}

// DescripcionDesdeNombre da un texto legible cuando no hay catalogo.json.
func DescripcionDesdeNombre(nombre string) string {
	texto := strings.ReplaceAll(nombre, "-", " ")
	if texto == "" {
		return ""
	}
	return strings.ToUpper(texto[:1]) + texto[1:]
}
