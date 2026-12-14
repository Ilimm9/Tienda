package cuenta

import (
	"github.com/google/uuid"
	cuentadomain "tienda/backend/internal/domain/cuenta"
)

// ProfileRepository lee el perfil personal (nombre y teléfono) de un usuario.
type ProfileRepository interface {
	FindProfileByUserID(userID uuid.UUID) (*cuentadomain.PerfilUsuario, error)
}

// PerfilService expone el perfil personal para la sesión y la página Mi cuenta.
type PerfilService struct{ profiles ProfileRepository }

func NewPerfilService(profiles ProfileRepository) *PerfilService {
	return &PerfilService{profiles: profiles}
}

// PerfilDeUsuario devuelve nil sin error cuando el usuario no tiene perfil registrado.
func (s *PerfilService) PerfilDeUsuario(userID uuid.UUID) (*cuentadomain.PerfilUsuario, error) {
	return s.profiles.FindProfileByUserID(userID)
}
