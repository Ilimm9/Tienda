package infrastructure

import (
	"context"
	"errors"
	"net/url"

	"tienda/backend/internal/domain"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// validExternalImageURL admite una dirección externa solo por HTTPS. Las del catálogo y las propias
// ya las resolvió el servidor y no pasan por aquí.
func validExternalImageURL(imageURL string) error {
	parsed, err := url.Parse(imageURL)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return errors.New("la URL de imagen no es válida")
	}
	return nil
}

func newProductImage(productID uuid.UUID, imageURL string, resuelta *domain.ImagenResuelta) domain.ProductoImagen {
	imagen := domain.ProductoImagen{ProductoID: productID, URL: imageURL, EsPrincipal: true}
	if resuelta == nil {
		return imagen
	}
	origen, id := resuelta.Origen, resuelta.ID
	imagen.URL, imagen.Origen = resuelta.URL, &origen
	if resuelta.MiniaturaURL != "" {
		miniatura := resuelta.MiniaturaURL
		imagen.MiniaturaURL = &miniatura
	}
	if origen == domain.ImagenPropia {
		imagen.ArchivoGrupoID = &id
	} else {
		imagen.CatalogoImagenID = &id
	}
	return imagen
}

// replaceProductImage conserva la fila cuando la imagen no cambió, para no perder de dónde vino.
func replaceProductImage(tx *gorm.DB, productID uuid.UUID, imageURL string, resuelta *domain.ImagenResuelta) error {
	if resuelta == nil && imageURL != "" {
		var iguales int64
		if err := tx.Model(&domain.ProductoImagen{}).Where("producto_id = ? AND es_principal = TRUE AND url = ?", productID, imageURL).Count(&iguales).Error; err != nil {
			return err
		}
		if iguales > 0 {
			return nil
		}
	}
	if err := tx.Where("producto_id = ? AND es_principal = TRUE", productID).Delete(&domain.ProductoImagen{}).Error; err != nil {
		return err
	}
	if imageURL == "" && resuelta == nil {
		return nil
	}
	imagen := newProductImage(productID, imageURL, resuelta)
	return tx.Create(&imagen).Error
}

// FotoPropia devuelve el grupo de archivos de la foto que subió el negocio, si el producto usa una.
func (r *ProductRepository) FotoPropia(ctx context.Context, negocioID, productoID uuid.UUID) (*uuid.UUID, error) {
	var grupos []uuid.UUID
	err := r.db.WithContext(ctx).Table("producto_imagenes pi").Joins("JOIN productos p ON p.id = pi.producto_id").
		Where("p.negocio_id = ? AND p.id = ? AND pi.es_principal = TRUE AND pi.archivo_grupo_id IS NOT NULL", negocioID, productoID).Limit(1).Pluck("pi.archivo_grupo_id", &grupos).Error
	if err != nil || len(grupos) == 0 {
		return nil, err
	}
	return &grupos[0], nil
}

// ProductosSinImagen lista los productos activos sin foto, con sus códigos y los de sus variantes activas.
func (r *ProductRepository) ProductosSinImagen(ctx context.Context, negocioID uuid.UUID) ([]domain.ProductoSinImagen, error) {
	var filas []struct {
		ID     uuid.UUID
		Nombre string
		Codigo *string
	}
	if err := r.db.WithContext(ctx).Raw(`SELECT p.id, p.nombre, pc.codigo FROM productos p
		LEFT JOIN producto_variantes pv ON pv.producto_id = p.id AND pv.activo = TRUE
		LEFT JOIN producto_codigos pc ON pc.negocio_id = p.negocio_id AND (pc.producto_id = p.id OR pc.producto_variante_id = pv.id)
		WHERE p.negocio_id = ? AND p.activo = TRUE AND NOT EXISTS (SELECT 1 FROM producto_imagenes pi WHERE pi.producto_id = p.id)
		GROUP BY p.id, p.nombre, pc.codigo, pc.es_principal ORDER BY lower(p.nombre), p.id, pc.es_principal DESC NULLS LAST, pc.codigo`, negocioID).Scan(&filas).Error; err != nil {
		return nil, err
	}
	productos := []domain.ProductoSinImagen{}
	for _, fila := range filas {
		if len(productos) == 0 || productos[len(productos)-1].ID != fila.ID {
			productos = append(productos, domain.ProductoSinImagen{ID: fila.ID, Nombre: fila.Nombre})
		}
		if fila.Codigo != nil {
			ultimo := &productos[len(productos)-1]
			ultimo.Codigos = append(ultimo.Codigos, *fila.Codigo)
		}
	}
	return productos, nil
}

func (r *ProductRepository) AsignarImagenes(ctx context.Context, negocioID uuid.UUID, asignaciones map[uuid.UUID]domain.ImagenResuelta) (int, error) {
	asignadas := 0
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		ids := make([]uuid.UUID, 0, len(asignaciones))
		for id := range asignaciones {
			ids = append(ids, id)
		}
		// El bloqueo evita que una edición simultánea deje dos imágenes principales.
		var vigentes []uuid.UUID
		if err := tx.Model(&domain.Producto{}).Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("id IN ? AND negocio_id = ? AND activo = TRUE", ids, negocioID).Order("id").Pluck("id", &vigentes).Error; err != nil {
			return err
		}
		var conImagen []uuid.UUID
		if err := tx.Model(&domain.ProductoImagen{}).Where("producto_id IN ?", ids).Pluck("producto_id", &conImagen).Error; err != nil {
			return err
		}
		ocupados := make(map[uuid.UUID]bool, len(conImagen))
		for _, id := range conImagen {
			ocupados[id] = true
		}
		nuevas := make([]domain.ProductoImagen, 0, len(vigentes))
		for _, id := range vigentes {
			if !ocupados[id] {
				resuelta := asignaciones[id]
				nuevas = append(nuevas, newProductImage(id, resuelta.URL, &resuelta))
			}
		}
		asignadas = len(nuevas)
		if asignadas == 0 {
			return nil
		}
		return tx.CreateInBatches(&nuevas, 500).Error
	})
	return asignadas, err
}
