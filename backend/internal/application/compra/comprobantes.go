package compra

import (
	"context"
	"log"

	archivoapp "tienda/backend/internal/application/archivo"
	archivodominio "tienda/backend/internal/domain/archivo"
	"tienda/backend/internal/domain/compra"

	"github.com/google/uuid"
)

// Archivos es el contrato con el dominio `archivo`.
type Archivos interface {
	FirmarSueltos(ctx context.Context, dueno archivoapp.Propietario, clase archivodominio.Clase, anuncios []archivoapp.Anuncio) ([]archivoapp.Firma, error)
	Confirmar(ctx context.Context, dueno archivoapp.Propietario, clase archivodominio.Clase, grupoID uuid.UUID) ([]archivodominio.Archivo, error)
	Listos(ctx context.Context, negocioID *uuid.UUID, clase archivodominio.Clase, grupoID uuid.UUID) ([]archivodominio.Archivo, error)
	EnlaceTemporal(ctx context.Context, negocioID uuid.UUID, clase archivodominio.Clase, grupoID uuid.UUID) (string, error)
	Vincular(ctx context.Context, dueno archivoapp.Propietario, clase archivodominio.Clase, grupos []uuid.UUID) error
	Desvincular(ctx context.Context, grupos []uuid.UUID) error
	Retirar(ctx context.Context, clase archivodominio.Clase, negocioID *uuid.UUID, grupos []uuid.UUID) error
}

type ComprobanteRepository interface {
	// AgregarComprobantes respeta el máximo por compra y deja el cambio en su historial.
	AgregarComprobantes(ctx context.Context, negocioID, usuarioID, compraID uuid.UUID, nuevos []compra.Comprobante) error
	QuitarComprobante(ctx context.Context, negocioID, usuarioID, compraID, archivoID uuid.UUID) error
	TieneComprobante(ctx context.Context, negocioID, compraID, archivoID uuid.UUID) (bool, error)
}

// ComprobanteService une tickets y facturas digitalizados con su compra.
// Ninguno de sus fallos impide registrar la compra.
type ComprobanteService struct {
	repo     ComprobanteRepository
	archivos Archivos
}

func NewComprobanteService(repo ComprobanteRepository, archivos Archivos) *ComprobanteService {
	return &ComprobanteService{repo: repo, archivos: archivos}
}

func (s *ComprobanteService) Firmar(ctx context.Context, negocioID, usuarioID uuid.UUID, anuncios []archivoapp.Anuncio) ([]archivoapp.Firma, error) {
	if len(anuncios) == 0 || len(anuncios) > compra.MaximoComprobantes {
		return nil, compra.ErrDemasiadosComprobantes
	}
	return s.archivos.FirmarSueltos(ctx, archivoapp.Propietario{NegocioID: &negocioID, UsuarioID: usuarioID}, archivodominio.ClaseTicket, anuncios)
}

// Confirmar comprueba lo subido. Todavía no lo une a una compra.
func (s *ComprobanteService) Confirmar(ctx context.Context, negocioID, usuarioID, archivoID uuid.UUID) error {
	_, err := s.archivos.Confirmar(ctx, archivoapp.Propietario{NegocioID: &negocioID, UsuarioID: usuarioID}, archivodominio.ClaseTicket, archivoID)
	return err
}

// Adjuntar une archivos ya comprobados que subió la misma persona.
func (s *ComprobanteService) Adjuntar(ctx context.Context, negocioID, usuarioID, compraID uuid.UUID, archivoIDs []uuid.UUID) error {
	if len(archivoIDs) == 0 {
		return nil
	}
	if len(archivoIDs) > compra.MaximoComprobantes {
		return compra.ErrDemasiadosComprobantes
	}
	nuevos := make([]compra.Comprobante, 0, len(archivoIDs))
	for _, archivoID := range archivoIDs {
		listos, err := s.archivos.Listos(ctx, &negocioID, archivodominio.ClaseTicket, archivoID)
		if err != nil {
			return err
		}
		nuevos = append(nuevos, compra.Comprobante{ArchivoID: archivoID, Tipo: listos[0].Tipo, Tamano: listos[0].Tamano})
	}
	if err := s.archivos.Vincular(ctx, archivoapp.Propietario{NegocioID: &negocioID, UsuarioID: usuarioID}, archivodominio.ClaseTicket, archivoIDs); err != nil {
		return err
	}
	if err := s.repo.AgregarComprobantes(ctx, negocioID, usuarioID, compraID, nuevos); err != nil {
		if deshacer := s.archivos.Desvincular(ctx, archivoIDs); deshacer != nil {
			log.Printf("comprobantes: no fue posible liberar archivos: %v", deshacer)
		}
		return err
	}
	return nil
}

// Agregar comprueba lo subido y lo une a una compra registrada. Repetirla no falla ni duplica,
// por si la respuesta anterior se perdió en el camino.
func (s *ComprobanteService) Agregar(ctx context.Context, negocioID, usuarioID, compraID, archivoID uuid.UUID) error {
	unido, err := s.repo.TieneComprobante(ctx, negocioID, compraID, archivoID)
	if err != nil || unido {
		return err
	}
	if err := s.Confirmar(ctx, negocioID, usuarioID, archivoID); err != nil {
		return err
	}
	return s.Adjuntar(ctx, negocioID, usuarioID, compraID, []uuid.UUID{archivoID})
}

// Quitar deja de mostrar el comprobante; el archivo se borra 30 días después.
func (s *ComprobanteService) Quitar(ctx context.Context, negocioID, usuarioID, compraID, archivoID uuid.UUID) error {
	if err := s.repo.QuitarComprobante(ctx, negocioID, usuarioID, compraID, archivoID); err != nil {
		return err
	}
	if err := s.archivos.Retirar(ctx, archivodominio.ClaseTicket, &negocioID, []uuid.UUID{archivoID}); err != nil {
		log.Printf("comprobantes: no fue posible retirar un archivo: %v", err)
	}
	return nil
}

// Enlace devuelve una dirección de 5 minutos. Exige que el archivo sea de esa compra.
func (s *ComprobanteService) Enlace(ctx context.Context, negocioID, compraID, archivoID uuid.UUID) (string, error) {
	existe, err := s.repo.TieneComprobante(ctx, negocioID, compraID, archivoID)
	if err != nil {
		return "", err
	}
	if !existe {
		return "", compra.ErrComprobanteNoEncontrado
	}
	return s.archivos.EnlaceTemporal(ctx, negocioID, archivodominio.ClaseTicket, archivoID)
}
