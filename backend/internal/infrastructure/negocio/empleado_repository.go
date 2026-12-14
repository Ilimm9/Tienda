package negocio

import (
	"context"
	"errors"
	"strings"
	"time"

	application "tienda/backend/internal/application/negocio"
	domain "tienda/backend/internal/domain/negocio"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type EmpleadoRepository struct {
	db *gorm.DB
}

func NewEmpleadoRepository(db *gorm.DB) *EmpleadoRepository {
	return &EmpleadoRepository{db: db}
}

func (r *EmpleadoRepository) ObtenerContextoNegocio(ctx context.Context, usuarioID, negocioID uuid.UUID) (domain.ContextoNegocioSucursal, error) {
	var contexto domain.ContextoNegocioSucursal
	err := r.db.WithContext(ctx).Table("negocios AS n").
		Select("n.estado AS estado_negocio, m.tipo_miembro").
		Joins("JOIN membresias_negocio m ON m.negocio_id = n.id AND m.usuario_id = ? AND m.estado = 'activo'", usuarioID).
		Where(membresiaHabilitada).
		Where("n.id = ?", negocioID).
		Take(&contexto).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return domain.ContextoNegocioSucursal{}, application.ErrNegocioNoEncontrado
	}
	return contexto, err
}

func (r *EmpleadoRepository) PermisosEfectivos(ctx context.Context, usuarioID, negocioID uuid.UUID) ([]string, error) {
	return permisosEfectivos(ctx, r.db, usuarioID, negocioID)
}

func (r *EmpleadoRepository) Listar(ctx context.Context, negocioID uuid.UUID, estado, buscar string) ([]domain.EmpleadoResumen, error) {
	items := make([]domain.EmpleadoResumen, 0)
	query := r.db.WithContext(ctx).Table("empleados AS e").
		Select(`e.id, e.negocio_id, e.numero_empleado, e.correo, e.telefono, e.puesto_id, p.nombre AS puesto, e.estado,
			(e.membresia_id IS NOT NULL) AS tiene_cuenta,
            COALESCE((SELECT json_agg(json_build_object('id',r.id,'nombre',r.nombre) ORDER BY r.nombre,r.id)
                FROM roles_membresia rm JOIN roles r ON r.id=rm.rol_id
                WHERE rm.membresia_negocio_id=e.membresia_id AND r.negocio_id=e.negocio_id AND r.activo), '[]') AS roles,
            (SELECT json_build_object('estado',i.estado,'expira_en',i.expira_en,'aceptada_en',i.aceptado_en)
                FROM invitaciones_negocio i WHERE i.negocio_id=e.negocio_id AND i.empleado_id=e.id
                ORDER BY i.creado_en DESC,i.id DESC LIMIT 1) AS ultima_invitacion,
			e.nombre, e.segundo_nombre, e.primer_apellido, e.segundo_apellido,
			e.creado_en, e.actualizado_en`).
		Joins("LEFT JOIN puestos_negocio p ON p.id = e.puesto_id").
		Where("e.negocio_id = ?", negocioID)
	if estado != "" && estado != "todos" {
		query = query.Where("e.estado = ?", estado)
	}
	if buscar != "" {
		patron := "%" + strings.ToLower(buscar) + "%"
		query = query.Where(`lower(e.nombre) LIKE ? OR lower(e.primer_apellido) LIKE ?
			OR lower(COALESCE(e.numero_empleado, '')) LIKE ? OR lower(COALESCE(e.correo, '')) LIKE ?`,
			patron, patron, patron, patron)
	}

	type fila struct {
		domain.EmpleadoResumen
		Nombre          string
		SegundoNombre   *string
		PrimerApellido  string
		SegundoApellido *string
	}
	filas := make([]fila, 0)
	err := query.Order("e.primer_apellido ASC, e.nombre ASC, e.id ASC").Scan(&filas).Error
	if err != nil {
		return nil, err
	}
	for _, actual := range filas {
		resumen := actual.EmpleadoResumen
		resumen.NombreCompleto = domain.NombreCompletoEmpleado(
			actual.Nombre, actual.SegundoNombre, actual.PrimerApellido, actual.SegundoApellido)
		items = append(items, resumen)
	}
	return items, nil
}

func (r *EmpleadoRepository) Obtener(ctx context.Context, negocioID, empleadoID uuid.UUID) (domain.EmpleadoDetalle, error) {
	var detalle domain.EmpleadoDetalle
	err := r.db.WithContext(ctx).Table("empleados AS e").
		Select(`e.id, e.negocio_id, e.membresia_id, e.numero_empleado, e.nombre, e.segundo_nombre,
			e.primer_apellido, e.segundo_apellido, e.correo, e.telefono, e.puesto_id, p.nombre AS puesto, e.estado,
			e.contratado_en, e.terminado_en, (e.membresia_id IS NOT NULL) AS tiene_cuenta,
			e.creado_en, e.actualizado_en`).
		Joins("LEFT JOIN puestos_negocio p ON p.id = e.puesto_id").
		Where("e.id = ? AND e.negocio_id = ?", empleadoID, negocioID).
		Take(&detalle).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return domain.EmpleadoDetalle{}, application.ErrEmpleadoNoEncontrado
	}
	if err != nil {
		return domain.EmpleadoDetalle{}, err
	}
	detalle.NombreCompleto = domain.NombreCompletoEmpleado(
		detalle.Nombre, detalle.SegundoNombre, detalle.PrimerApellido, detalle.SegundoApellido)
	return detalle, nil
}

func (r *EmpleadoRepository) ExisteNumero(ctx context.Context, negocioID uuid.UUID, numero string, excluir *uuid.UUID) (bool, error) {
	query := r.db.WithContext(ctx).Table("empleados").
		Where("negocio_id = ? AND upper(numero_empleado) = upper(?)", negocioID, numero)
	if excluir != nil {
		query = query.Where("id <> ?", *excluir)
	}
	var total int64
	err := query.Count(&total).Error
	return total > 0, err
}

func (r *EmpleadoRepository) PuestoActivo(ctx context.Context, negocioID, puestoID uuid.UUID) (bool, error) {
	var total int64
	err := r.db.WithContext(ctx).Table("puestos_negocio").
		Where("id = ? AND negocio_id = ? AND activo = TRUE", puestoID, negocioID).Count(&total).Error
	return total > 0, err
}

func (r *EmpleadoRepository) CorreoEnUso(ctx context.Context, negocioID uuid.UUID, correo string, excluir *uuid.UUID) (bool, error) {
	return correoEnUsoEnNegocio(r.db.WithContext(ctx), negocioID, correo, excluir)
}

// correoEnUsoEnNegocio revisa a los demás empleados y a los miembros con cuenta: el propietario
// no tiene fila de empleado y aun así su correo no debe repetirse en el equipo.
func correoEnUsoEnNegocio(db *gorm.DB, negocioID uuid.UUID, correo string, excluir *uuid.UUID) (bool, error) {
	empleados := db.Table("empleados").Where("negocio_id = ? AND lower(correo) = lower(?)", negocioID, correo)
	miembros := db.Table("membresias_negocio m").
		Joins("JOIN usuarios u ON u.id = m.usuario_id").
		Where("m.negocio_id = ? AND lower(u.correo) = lower(?)", negocioID, correo)
	if excluir != nil {
		empleados = empleados.Where("id <> ?", *excluir)
		miembros = miembros.Where("NOT EXISTS (SELECT 1 FROM empleados e WHERE e.id = ? AND e.membresia_id = m.id)", *excluir)
	}
	var total int64
	if err := empleados.Count(&total).Error; err != nil || total > 0 {
		return total > 0, err
	}
	err := miembros.Count(&total).Error
	return total > 0, err
}

// errorCorreoDuplicado traduce la violación del índice único cuando dos altas simultáneas pasan la consulta previa.
func errorCorreoDuplicado(err error) error {
	if err != nil && strings.Contains(err.Error(), indiceCorreoEmpleado) {
		return application.ErrEmpleadoCorreoDuplicado
	}
	return err
}

func (r *EmpleadoRepository) Crear(ctx context.Context, negocioID, creadoPor uuid.UUID, input domain.CrearEmpleadoInput) (uuid.UUID, error) {
	empleado := domain.Empleado{
		NegocioID: negocioID, NumeroEmpleado: input.NumeroEmpleado,
		Nombre: input.Nombre, SegundoNombre: input.SegundoNombre,
		PrimerApellido: input.PrimerApellido, SegundoApellido: input.SegundoApellido,
		Correo: input.Correo, Telefono: input.Telefono, PuestoID: input.PuestoID,
		Estado: domain.EstadoEmpleadoPendiente, ContratadoEn: parsearFecha(input.ContratadoEn),
		CreadoPorUsuarioID: creadoPor,
	}
	err := r.db.WithContext(ctx).Create(&empleado).Error
	return empleado.ID, errorCorreoDuplicado(err)
}

func (r *EmpleadoRepository) Actualizar(ctx context.Context, negocioID, empleadoID uuid.UUID, input domain.ActualizarEmpleadoInput) error {
	cambios := map[string]any{}
	asignarOpcional(cambios, "numero_empleado", input.NumeroEmpleado)
	asignarOpcional(cambios, "segundo_nombre", input.SegundoNombre)
	asignarOpcional(cambios, "segundo_apellido", input.SegundoApellido)
	asignarOpcional(cambios, "correo", input.Correo)
	asignarOpcional(cambios, "telefono", input.Telefono)
	if input.PuestoID.Set {
		cambios["puesto_id"] = input.PuestoID.Value
	}
	if input.Nombre.Set && input.Nombre.Value != nil {
		cambios["nombre"] = *input.Nombre.Value
	}
	if input.PrimerApellido.Set && input.PrimerApellido.Value != nil {
		cambios["primer_apellido"] = *input.PrimerApellido.Value
	}
	if input.Estado.Set && input.Estado.Value != nil {
		cambios["estado"] = *input.Estado.Value
		// Terminar sin fecha explícita deja constancia del día en que ocurrió.
		if *input.Estado.Value == domain.EstadoEmpleadoTerminado && !input.TerminadoEn.Set {
			cambios["terminado_en"] = time.Now().UTC()
		}
	}
	if input.ContratadoEn.Set {
		cambios["contratado_en"] = parsearFecha(input.ContratadoEn.Value)
	}
	if input.TerminadoEn.Set {
		cambios["terminado_en"] = parsearFecha(input.TerminadoEn.Value)
	}
	if len(cambios) == 0 {
		return nil
	}
	cambios["actualizado_en"] = time.Now().UTC()
	return errorCorreoDuplicado(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := bloquearAccesoNegocio(tx, negocioID); err != nil {
			return err
		}
		empleado, err := bloquearEmpleado(tx, negocioID, empleadoID)
		if err != nil {
			return err
		}
		if input.Estado.Set && input.Estado.Value != nil {
			estado := *input.Estado.Value
			if empleado.Estado == domain.EstadoEmpleadoTerminado && estado != domain.EstadoEmpleadoTerminado && !(empleado.MembresiaID == nil && estado == domain.EstadoEmpleadoPendiente) {
				return &application.ErrorValidacion{Campos: map[string]string{"estado": "una baja requiere reasignar roles y sucursales desde Reactivar acceso"}}
			}
			if estado != domain.EstadoEmpleadoActivo && empleado.MembresiaID != nil {
				queda, err := NewRolRepository(tx).QuedaPropietarioConRolSistema(ctx, negocioID, *empleado.MembresiaID, nil)
				if err != nil {
					return err
				}
				if !queda {
					return application.ErrPropietarioSinRol
				}
			}
			if estado == domain.EstadoEmpleadoTerminado {
				if err := tx.Table("asignaciones_empleado_sucursal").Where("empleado_id = ? AND activo = TRUE", empleadoID).
					Updates(map[string]any{"activo": false, "es_principal": false, "finalizado_en": time.Now().UTC()}).Error; err != nil {
					return err
				}
			}
		}
		return tx.Table("empleados").Where("id = ? AND negocio_id = ?", empleadoID, negocioID).Updates(cambios).Error
	}))
}

func asignarOpcional(cambios map[string]any, columna string, campo domain.Optional[string]) {
	if !campo.Set {
		return
	}
	if campo.Value == nil {
		cambios[columna] = nil
		return
	}
	cambios[columna] = *campo.Value
}

func parsearFecha(valor *string) *time.Time {
	if valor == nil {
		return nil
	}
	fecha, err := time.Parse("2006-01-02", *valor)
	if err != nil {
		return nil
	}
	return &fecha
}

func (r *EmpleadoRepository) Reactivar(ctx context.Context, usuarioID, negocioID, empleadoID uuid.UUID, input domain.ReactivarEmpleadoInput) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := bloquearAccesoNegocio(tx, negocioID); err != nil {
			return err
		}
		empleado, err := bloquearEmpleado(tx, negocioID, empleadoID)
		if err != nil {
			return err
		}
		if empleado.Estado != domain.EstadoEmpleadoTerminado || empleado.MembresiaID == nil {
			return &application.ErrorValidacion{Campos: map[string]string{"estado": "solo se reactiva acceso de un empleado dado de baja con cuenta"}}
		}
		var membresia domain.MembresiaNegocio
		if err := tx.First(&membresia, "id = ?", *empleado.MembresiaID).Error; err != nil {
			return err
		}
		if membresia.Estado != "activo" {
			return application.ErrInvitacionMembresiaInactiva
		}
		permisos, err := permisosEfectivos(ctx, tx, usuarioID, negocioID)
		if err != nil {
			return err
		}
		for _, requerido := range []string{domain.PermisoEmpleadoGestionar, domain.PermisoRolAsignar, domain.PermisoAsignacionEditar} {
			ok := false
			for _, codigo := range permisos {
				if codigo == requerido {
					ok = true
				}
			}
			if !ok {
				return application.ErrEmpleadoProhibido
			}
		}
		roles := rolesSinDuplicados(input.Roles)
		if len(roles) == 0 || len(input.Sucursales) == 0 {
			return &application.ErrorValidacion{Campos: map[string]string{"reactivacion": "selecciona roles y sucursales"}}
		}
		var existentes int64
		if err := tx.Table("roles").Where("id IN ? AND negocio_id = ? AND activo = TRUE", roles, negocioID).Count(&existentes).Error; err != nil {
			return err
		}
		if int(existentes) != len(roles) {
			return application.ErrRolNoEncontrado
		}
		delegables, err := rolesDelegables(ctx, tx, usuarioID, negocioID, roles, nil)
		if err != nil {
			return err
		}
		if !delegables {
			return application.ErrRolNoDelegable
		}
		for _, sucursalID := range rolesSinDuplicados(input.Sucursales) {
			activa, err := sucursalActiva(tx, negocioID, sucursalID)
			if err != nil {
				return err
			}
			if !activa {
				return application.ErrAsignacionSucursalAjena
			}
		}
		if err := NewRolRepository(tx).ReemplazarRolesDeMembresia(ctx, negocioID, membresia.ID, roles, usuarioID); err != nil {
			return err
		}
		if err := tx.Table("asignaciones_empleado_sucursal").Where("empleado_id = ? AND activo = TRUE", empleadoID).Updates(map[string]any{"activo": false, "es_principal": false, "finalizado_en": time.Now().UTC()}).Error; err != nil {
			return err
		}
		for _, sucursalID := range rolesSinDuplicados(input.Sucursales) {
			if err := asignarSucursalInvitada(tx, negocioID, empleadoID, sucursalID); err != nil {
				return err
			}
		}
		return tx.Table("empleados").Where("id = ?", empleadoID).Updates(map[string]any{"estado": domain.EstadoEmpleadoActivo, "terminado_en": nil, "actualizado_en": time.Now().UTC()}).Error
	})
}

func rolesSinDuplicados(ids []uuid.UUID) []uuid.UUID {
	vistos := make(map[uuid.UUID]bool, len(ids))
	lista := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if !vistos[id] {
			vistos[id] = true
			lista = append(lista, id)
		}
	}
	return lista
}
