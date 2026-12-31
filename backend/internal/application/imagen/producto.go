package imagen

import (
	"context"
	"errors"

	archivoapp "tienda/backend/internal/application/archivo"
	"tienda/backend/internal/domain"
	archivodominio "tienda/backend/internal/domain/archivo"
	dominio "tienda/backend/internal/domain/imagen"

	"github.com/google/uuid"
)

const maximoAsignacion = 5000

// Productos es el contrato con el catálogo del negocio para la asignación masiva.
type Productos interface {
	ProductosSinImagen(ctx context.Context, negocioID uuid.UUID) ([]domain.ProductoSinImagen, error)
	// AsignarImagenes omite los productos que ya recibieron una imagen o dejaron de estar activos.
	AsignarImagenes(ctx context.Context, negocioID uuid.UUID, asignaciones map[uuid.UUID]domain.ImagenResuelta) (int, error)
}

// ProductoService resuelve la imagen que un negocio pone en sus productos.
type ProductoService struct {
	catalogo  *CatalogoService
	archivos  Archivos
	productos Productos
}

func NewProductoService(catalogo *CatalogoService, archivos Archivos, productos Productos) *ProductoService {
	return &ProductoService{catalogo: catalogo, archivos: archivos, productos: productos}
}

func (s *ProductoService) Catalogo() *CatalogoService { return s.catalogo }

// FirmarFoto permite subir una foto propia, ya reducida a tres tamaños por el navegador.
func (s *ProductoService) FirmarFoto(ctx context.Context, negocioID, usuarioID uuid.UUID, anuncios []archivoapp.Anuncio) ([]archivoapp.Firma, error) {
	return s.archivos.FirmarImagen(ctx, archivoapp.Propietario{NegocioID: &negocioID, UsuarioID: usuarioID}, archivodominio.ClaseProducto, anuncios)
}

func (s *ProductoService) ConfirmarFoto(ctx context.Context, negocioID, usuarioID, grupoID uuid.UUID) (domain.ImagenResuelta, error) {
	archivos, err := s.archivos.Confirmar(ctx, archivoapp.Propietario{NegocioID: &negocioID, UsuarioID: usuarioID}, archivodominio.ClaseProducto, grupoID)
	if err != nil {
		return domain.ImagenResuelta{}, err
	}
	return s.propia(grupoID, archivos), nil
}

func (s *ProductoService) propia(grupoID uuid.UUID, archivos []archivodominio.Archivo) domain.ImagenResuelta {
	resuelta := domain.ImagenResuelta{Origen: domain.ImagenPropia, ID: grupoID}
	for _, archivo := range archivos {
		switch archivo.Medida {
		case archivodominio.MedidaGrande:
			resuelta.URL = s.archivos.URLPublica(archivo.Clave)
		case archivodominio.MedidaChica:
			resuelta.MiniaturaURL = s.archivos.URLPublica(archivo.Clave)
		}
	}
	return resuelta
}

func (s *ProductoService) delCatalogo(imagen dominio.Imagen) domain.ImagenResuelta {
	return domain.ImagenResuelta{Origen: domain.ImagenCatalogo, ID: imagen.ID, URL: s.archivos.URLPublica(imagen.ClaveGrande), MiniaturaURL: s.archivos.URLPublica(imagen.ClaveChica)}
}

// Resolver convierte la elección en direcciones. Las direcciones nunca vienen del navegador:
// una del catálogo debe estar publicada y una foto propia debe ser del mismo negocio.
func (s *ProductoService) Resolver(ctx context.Context, negocioID uuid.UUID, elegida domain.ImagenElegida) (domain.ImagenResuelta, error) {
	switch elegida.Origen {
	case domain.ImagenCatalogo:
		imagen, err := s.catalogo.repo.PorID(ctx, elegida.ID)
		if err != nil {
			if errors.Is(err, dominio.ErrImagenNoExiste) {
				return domain.ImagenResuelta{}, domain.ErrImagenNoDisponible
			}
			return domain.ImagenResuelta{}, err
		}
		resuelta := s.delCatalogo(imagen)
		if imagen.Estado != dominio.EstadoPublicada || resuelta.URL == "" {
			return domain.ImagenResuelta{}, domain.ErrImagenNoDisponible
		}
		return resuelta, nil
	case domain.ImagenPropia:
		archivos, err := s.archivos.Listos(ctx, &negocioID, archivodominio.ClaseProducto, elegida.ID)
		if errors.Is(err, archivoapp.ErrNoEncontrado) {
			return domain.ImagenResuelta{}, domain.ErrImagenNoDisponible
		}
		if err != nil {
			return domain.ImagenResuelta{}, err
		}
		return s.propia(elegida.ID, archivos), nil
	}
	return domain.ImagenResuelta{}, domain.ErrImagenNoDisponible
}

// UsarPropia reserva la foto para un producto; falla si es de otra persona o ya se usó.
func (s *ProductoService) UsarPropia(ctx context.Context, negocioID, usuarioID, grupoID uuid.UUID) error {
	err := s.archivos.Vincular(ctx, archivoapp.Propietario{NegocioID: &negocioID, UsuarioID: usuarioID}, archivodominio.ClaseProducto, []uuid.UUID{grupoID})
	if errors.Is(err, archivoapp.ErrNoEncontrado) {
		return domain.ErrImagenNoDisponible
	}
	return err
}

func (s *ProductoService) LiberarPropia(ctx context.Context, grupoID uuid.UUID) error {
	return s.archivos.Desvincular(ctx, []uuid.UUID{grupoID})
}

func (s *ProductoService) RetirarPropia(ctx context.Context, negocioID, grupoID uuid.UUID) error {
	return s.archivos.Retirar(ctx, archivodominio.ClaseProducto, &negocioID, []uuid.UUID{grupoID})
}

// PorCodigo sugiere la imagen publicada de ese código; nil si no hay.
func (s *ProductoService) PorCodigo(ctx context.Context, codigo string) (*domain.ImagenSugerida, error) {
	encontradas, err := s.catalogo.repo.PorCodigos(ctx, dominio.CodigosEquivalentes(codigo))
	if err != nil {
		return nil, err
	}
	for _, equivalente := range dominio.CodigosEquivalentes(codigo) {
		imagen, existe := encontradas[equivalente]
		if !existe {
			continue
		}
		resuelta := s.delCatalogo(imagen)
		if resuelta.URL == "" {
			return nil, nil
		}
		return &domain.ImagenSugerida{ImagenResuelta: resuelta, Descripcion: imagen.Descripcion, Contenido: imagen.Contenido, Unidad: imagen.Unidad}, nil
	}
	return nil, nil
}

// Asignacion propone una imagen para un producto que no tiene.
type Asignacion struct {
	ProductoID   uuid.UUID `json:"producto_id"`
	Producto     string    `json:"producto"`
	Codigo       string    `json:"codigo"`
	ImagenID     uuid.UUID `json:"imagen_id"`
	Imagen       string    `json:"imagen"`
	URL          string    `json:"url"`
	MiniaturaURL string    `json:"miniatura_url"`
	// Distintas son las imágenes que coinciden con sus variantes; si hay más de una, la persona decide.
	Distintas int `json:"distintas"`
	resuelta  domain.ImagenResuelta
}

type VistaAsignacion struct {
	Items []Asignacion `json:"items"`
	// SinImagen son todos los productos activos sin foto; Dudosos son los Items cuyas variantes tienen imágenes distintas.
	SinImagen int `json:"sin_imagen"`
	Dudosos   int `json:"dudosos"`
}

// VistaPreviaAsignacion no cambia nada: muestra qué recibiría imagen.
func (s *ProductoService) VistaPreviaAsignacion(ctx context.Context, negocioID uuid.UUID) (VistaAsignacion, error) {
	productos, err := s.productos.ProductosSinImagen(ctx, negocioID)
	if err != nil {
		return VistaAsignacion{}, err
	}
	vista := VistaAsignacion{Items: []Asignacion{}, SinImagen: len(productos)}
	codigos := []string{}
	for _, producto := range productos {
		for _, codigo := range producto.Codigos {
			codigos = append(codigos, dominio.CodigosEquivalentes(codigo)...)
		}
	}
	imagenes, err := s.catalogo.repo.PorCodigos(ctx, codigos)
	if err != nil {
		return VistaAsignacion{}, err
	}
	for _, producto := range productos {
		var elegida *dominio.Imagen
		var codigoElegido string
		distintas := map[uuid.UUID]bool{}
		for _, codigo := range producto.Codigos {
			for _, equivalente := range dominio.CodigosEquivalentes(codigo) {
				imagen, existe := imagenes[equivalente]
				if !existe {
					continue
				}
				if elegida == nil {
					elegida, codigoElegido = &imagen, codigo
				}
				distintas[imagen.ID] = true
			}
		}
		if elegida == nil {
			continue
		}
		resuelta := s.delCatalogo(*elegida)
		if resuelta.URL == "" {
			continue
		}
		if len(distintas) > 1 {
			vista.Dudosos++
		}
		vista.Items = append(vista.Items, Asignacion{ProductoID: producto.ID, Producto: producto.Nombre, Codigo: codigoElegido, ImagenID: elegida.ID,
			Imagen: elegida.Descripcion, URL: resuelta.URL, MiniaturaURL: resuelta.MiniaturaURL, Distintas: len(distintas), resuelta: resuelta})
	}
	return vista, nil
}

// ParAsignado es lo que la persona aceptó en la vista previa.
type ParAsignado struct {
	ProductoID uuid.UUID `json:"producto_id"`
	ImagenID   uuid.UUID `json:"imagen_id"`
}

// Asignar vuelve a calcular la coincidencia y aplica solo lo que se mostró y sigue siendo cierto.
func (s *ProductoService) Asignar(ctx context.Context, negocioID uuid.UUID, pares []ParAsignado) (int, error) {
	if len(pares) == 0 || len(pares) > maximoAsignacion {
		return 0, dominio.ErrSinSeleccion
	}
	vista, err := s.VistaPreviaAsignacion(ctx, negocioID)
	if err != nil {
		return 0, err
	}
	aceptados := make(map[ParAsignado]bool, len(pares))
	for _, par := range pares {
		aceptados[par] = true
	}
	asignaciones := map[uuid.UUID]domain.ImagenResuelta{}
	for _, item := range vista.Items {
		if aceptados[ParAsignado{ProductoID: item.ProductoID, ImagenID: item.ImagenID}] {
			asignaciones[item.ProductoID] = item.resuelta
		}
	}
	if len(asignaciones) == 0 {
		return 0, nil
	}
	return s.productos.AsignarImagenes(ctx, negocioID, asignaciones)
}
