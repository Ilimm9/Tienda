package domain

import (
	"errors"

	"github.com/google/uuid"
)

const (
	// ImagenCatalogo viene del catálogo de Stockion; ImagenPropia la subió el negocio.
	// Una imagen sin origen es una dirección externa, como las de la consulta por código.
	ImagenCatalogo = "CATALOGO"
	ImagenPropia   = "PROPIA"
)

var ErrImagenNoDisponible = errors.New("la imagen elegida ya no está disponible; elige otra")

// ImagenElegida es lo que envía el formulario: identificadores, no direcciones.
type ImagenElegida struct {
	Origen string    `json:"origen"`
	ID     uuid.UUID `json:"id"`
}

type ImagenResuelta struct {
	Origen       string    `json:"origen"`
	ID           uuid.UUID `json:"id"`
	URL          string    `json:"url"`
	MiniaturaURL string    `json:"miniatura_url"`
}

// ImagenSugerida es la del catálogo que coincide con un código de barras.
type ImagenSugerida struct {
	ImagenResuelta
	Descripcion string   `json:"descripcion"`
	Contenido   *float64 `json:"contenido"`
	Unidad      *string  `json:"unidad"`
}

// ProductoSinImagen lleva los códigos del producto y de sus variantes, el principal primero.
type ProductoSinImagen struct {
	ID      uuid.UUID
	Nombre  string
	Codigos []string
}
