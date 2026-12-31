package application

import (
	"context"
	"log"
	"slices"

	"tienda/backend/internal/domain"

	"github.com/google/uuid"
)

const fuenteCatalogo = "catálogo de Stockion"

// ImagenesProducto es el contrato con el dominio `imagen`.
type ImagenesProducto interface {
	Resolver(ctx context.Context, negocioID uuid.UUID, elegida domain.ImagenElegida) (domain.ImagenResuelta, error)
	UsarPropia(ctx context.Context, negocioID, usuarioID, grupoID uuid.UUID) error
	LiberarPropia(ctx context.Context, grupoID uuid.UUID) error
	RetirarPropia(ctx context.Context, negocioID, grupoID uuid.UUID) error
	PorCodigo(ctx context.Context, codigo string) (*domain.ImagenSugerida, error)
}

// FotosProducto dice qué foto propia usa hoy un producto.
type FotosProducto interface {
	FotoPropia(ctx context.Context, negocioID, productoID uuid.UUID) (*uuid.UUID, error)
}

// ConImagenes activa el catálogo de Stockion y las fotos propias. Sin él, los productos funcionan como antes.
func (s *ProductService) ConImagenes(imagenes ImagenesProducto, fotos FotosProducto) *ProductService {
	s.imagenes, s.fotos = imagenes, fotos
	return s
}

func (s *ProductService) Create(businessID uuid.UUID, input domain.CreateProductInput) error {
	if input.Imagen == nil {
		return s.products.Create(businessID, input)
	}
	resuelta, reservada, err := s.reservarImagen(businessID, input.UsuarioID, *input.Imagen, nil)
	if err != nil {
		return err
	}
	input.ImagenResuelta, input.ImagenURL = resuelta, &resuelta.URL
	err = s.products.Create(businessID, input)
	if err != nil && reservada {
		s.liberarImagen(resuelta.ID)
	}
	return err
}

func (s *ProductService) Update(businessID, productID uuid.UUID, input domain.UpdateProductInput) error {
	if s.imagenes == nil && input.Imagen == nil {
		return s.products.Update(businessID, productID, input)
	}
	var anterior *uuid.UUID
	if s.fotos != nil {
		var err error
		if anterior, err = s.fotos.FotoPropia(context.Background(), businessID, productID); err != nil {
			return err
		}
	}
	reservada := false
	if input.Imagen != nil {
		resuelta, nueva, err := s.reservarImagen(businessID, input.UsuarioID, *input.Imagen, anterior)
		if err != nil {
			return err
		}
		input.ImagenResuelta, input.ImagenURL, reservada = resuelta, &resuelta.URL, nueva
	}
	if err := s.products.Update(businessID, productID, input); err != nil {
		if reservada {
			s.liberarImagen(input.ImagenResuelta.ID)
		}
		return err
	}
	if anterior == nil {
		return nil
	}
	// El producto ya se guardó: si la foto anterior no se puede retirar, solo queda ocupando espacio.
	actual, err := s.fotos.FotoPropia(context.Background(), businessID, productID)
	if err == nil && (actual == nil || *actual != *anterior) {
		err = s.imagenes.RetirarPropia(context.Background(), businessID, *anterior)
	}
	if err != nil {
		log.Printf("productos: no fue posible retirar la foto anterior: %v", err)
	}
	return nil
}

// reservarImagen resuelve la elección y aparta la foto propia para este producto. `actual` es la que ya usa:
// guardar dos veces el mismo formulario no debe fallar.
func (s *ProductService) reservarImagen(businessID, userID uuid.UUID, elegida domain.ImagenElegida, actual *uuid.UUID) (*domain.ImagenResuelta, bool, error) {
	if s.imagenes == nil {
		return nil, false, domain.ErrImagenNoDisponible
	}
	ctx := context.Background()
	resuelta, err := s.imagenes.Resolver(ctx, businessID, elegida)
	if err != nil {
		return nil, false, err
	}
	if resuelta.Origen != domain.ImagenPropia || (actual != nil && *actual == resuelta.ID) {
		return &resuelta, false, nil
	}
	if err := s.imagenes.UsarPropia(ctx, businessID, userID, resuelta.ID); err != nil {
		return nil, false, err
	}
	return &resuelta, true, nil
}

func (s *ProductService) liberarImagen(grupoID uuid.UUID) {
	if err := s.imagenes.LiberarPropia(context.Background(), grupoID); err != nil {
		log.Printf("productos: no fue posible liberar una foto: %v", err)
	}
}

// conImagenDelCatalogo une la consulta externa con el catálogo de Stockion, que nunca se guarda en caché.
// Si los catálogos externos fallan o no lo conocen, basta con encontrarlo en el propio.
func (s *ProductService) conImagenDelCatalogo(barcode string) (domain.ProductLookup, error) {
	encontrado, err := s.productLookup.LookupProduct(barcode)
	if s.imagenes == nil {
		return encontrado, err
	}
	sugerida, errCatalogo := s.imagenes.PorCodigo(context.Background(), barcode)
	if errCatalogo != nil {
		log.Printf("productos: no fue posible consultar el catálogo de imágenes: %v", errCatalogo)
	}
	if sugerida == nil {
		return encontrado, err
	}
	if err != nil {
		encontrado = domain.ProductLookup{CodigoBarras: barcode}
	}
	encontrado.ImagenCatalogo = sugerida
	if encontrado.Nombre == nil {
		descripcion := sugerida.Descripcion
		encontrado.Nombre = &descripcion
	}
	if encontrado.Contenido == nil && sugerida.Contenido != nil {
		encontrado.Contenido, encontrado.UnidadContenido = sugerida.Contenido, sugerida.Unidad
	}
	// Se copia: la lista puede pertenecer a la caché de la consulta externa.
	encontrado.Fuentes = append(slices.Clone(encontrado.Fuentes), fuenteCatalogo)
	return encontrado, nil
}
