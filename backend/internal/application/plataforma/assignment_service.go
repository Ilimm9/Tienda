package plataforma

import (
	"context"
	"errors"
	"strings"

	domain "tienda/backend/internal/domain/plataforma"

	"github.com/google/uuid"
)

var (
	ErrCuentaNoEncontrada = errors.New("cuenta no encontrada")
	ErrCuentaNoDisponible = errors.New("la cuenta debe estar activa y verificada")
	ErrCuentaConNegocios  = errors.New("la cuenta tiene membresías de negocio y no puede ser administradora de plataforma")
	ErrMotivoRequerido    = errors.New("el motivo es obligatorio")
	ErrRolDesconocido     = errors.New("el rol debe ser ADMIN_LECTURA o ADMIN_CATALOGO")
)

type AdminAsignado struct {
	UsuarioID uuid.UUID
	Correo    string
	Rol       string
	Asignado  bool
}

type AssignmentRepository interface {
	AsignarRol(ctx context.Context, correo, rol, motivo string) (AdminAsignado, error)
	RetirarRol(ctx context.Context, correo, rol, motivo string) (AdminAsignado, error)
	ListarAdmins(ctx context.Context) ([]AdminAsignado, error)
}

type AssignmentService struct{ repository AssignmentRepository }

func NewAssignmentService(repository AssignmentRepository) *AssignmentService {
	return &AssignmentService{repository: repository}
}

func (s *AssignmentService) Asignar(ctx context.Context, correo, rol, motivo string) (AdminAsignado, error) {
	correo = strings.ToLower(strings.TrimSpace(correo))
	motivo = strings.TrimSpace(motivo)
	if motivo == "" {
		return AdminAsignado{}, ErrMotivoRequerido
	}
	if rol = strings.ToUpper(strings.TrimSpace(rol)); !domain.EsRolPlataforma(rol) {
		return AdminAsignado{}, ErrRolDesconocido
	}
	return s.repository.AsignarRol(ctx, correo, rol, motivo)
}

func (s *AssignmentService) Retirar(ctx context.Context, correo, rol, motivo string) (AdminAsignado, error) {
	correo = strings.ToLower(strings.TrimSpace(correo))
	motivo = strings.TrimSpace(motivo)
	if motivo == "" {
		return AdminAsignado{}, ErrMotivoRequerido
	}
	if rol = strings.ToUpper(strings.TrimSpace(rol)); !domain.EsRolPlataforma(rol) {
		return AdminAsignado{}, ErrRolDesconocido
	}
	return s.repository.RetirarRol(ctx, correo, rol, motivo)
}

func (s *AssignmentService) Listar(ctx context.Context) ([]AdminAsignado, error) {
	return s.repository.ListarAdmins(ctx)
}
