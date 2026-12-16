package caja

import (
	"errors"
	"time"

	cajaapp "tienda/backend/internal/application/caja"
	"tienda/backend/internal/domain"
	cajadomain "tienda/backend/internal/domain/caja"
	"tienda/backend/internal/infrastructure"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

const nombreUsuario = `COALESCE(NULLIF(btrim(COALESCE(p.nombres, '') || ' ' || COALESCE(p.primer_apellido, '')), ''), u.correo)`

func (r *Repository) Personas(negocioID uuid.UUID) ([]cajaapp.Persona, error) {
	personas := []cajaapp.Persona{}
	err := r.db.Raw(`SELECT u.id, `+nombreUsuario+` AS nombre FROM membresias_negocio m
		JOIN usuarios u ON u.id = m.usuario_id LEFT JOIN perfil_usuarios p ON p.usuario_id = u.id
		WHERE m.negocio_id = ? AND m.estado = 'activo' ORDER BY nombre`, negocioID).Scan(&personas).Error
	return personas, err
}

func (r *Repository) Cajas(a cajaapp.Acceso) ([]cajadomain.Caja, error) {
	cajas := []cajadomain.Caja{}
	if err := r.db.Where("negocio_id = ? AND sucursal_id IN ?", a.NegocioID, a.Sucursales).Order("activa DESC, creado_en").Find(&cajas).Error; err != nil {
		return nil, err
	}
	return cajas, completarCajas(r.db, cajas)
}

func completarCajas(db *gorm.DB, cajas []cajadomain.Caja) error {
	ids := make([]uuid.UUID, 0, len(cajas))
	for i := range cajas {
		ids = append(ids, cajas[i].ID)
		cajas[i].Usuarios = []uuid.UUID{}
	}
	if len(ids) == 0 {
		return nil
	}
	var asignados []cajadomain.CajaUsuario
	if err := db.Where("caja_id IN ?", ids).Find(&asignados).Error; err != nil {
		return err
	}
	var abiertas []uuid.UUID
	if err := db.Model(&cajadomain.Sesion{}).Where("caja_id IN ? AND estado = ?", ids, cajadomain.EstadoAbierta).Pluck("caja_id", &abiertas).Error; err != nil {
		return err
	}
	for i := range cajas {
		for _, asignado := range asignados {
			if asignado.CajaID == cajas[i].ID {
				cajas[i].Usuarios = append(cajas[i].Usuarios, asignado.UsuarioID)
			}
		}
		for _, id := range abiertas {
			cajas[i].Abierta = cajas[i].Abierta || id == cajas[i].ID
		}
	}
	return nil
}

func (r *Repository) Crear(a cajaapp.Acceso, nueva cajadomain.Caja) (cajadomain.Caja, error) {
	usuarios := nueva.Usuarios
	err := r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&nueva).Error; err != nil {
			return nombreRepetido(err)
		}
		return asignar(tx, a.NegocioID, nueva.ID, usuarios)
	})
	return r.conDetalle(nueva, err)
}

func (r *Repository) Actualizar(a cajaapp.Acceso, cajaID uuid.UUID, input cajaapp.GuardarInput) (cajadomain.Caja, error) {
	var item cajadomain.Caja
	err := r.db.Transaction(func(tx *gorm.DB) error {
		var err error
		if item, err = bloquearCaja(tx, a, cajaID); err != nil {
			return err
		}
		if input.Nombre != nil {
			item.Nombre = *input.Nombre
		}
		if input.FondoSugerido != nil {
			item.FondoSugerido = *input.FondoSugerido
		}
		if input.Activa != nil {
			if !*input.Activa {
				abierta, err := tieneSesionAbierta(tx, cajaID)
				if err != nil {
					return err
				}
				if abierta {
					return cajaapp.ErrDesactivarAbierta
				}
			}
			item.Activa = *input.Activa
		}
		if err := tx.Save(&item).Error; err != nil {
			return nombreRepetido(err)
		}
		if input.Usuarios == nil {
			return nil
		}
		return asignar(tx, a.NegocioID, cajaID, *input.Usuarios)
	})
	return r.conDetalle(item, err)
}

func (r *Repository) conDetalle(item cajadomain.Caja, err error) (cajadomain.Caja, error) {
	if err != nil {
		return cajadomain.Caja{}, err
	}
	items := []cajadomain.Caja{item}
	err = completarCajas(r.db, items)
	return items[0], err
}

// asignar reemplaza las personas de la caja; todas deben ser miembros activos del negocio.
func asignar(tx *gorm.DB, negocioID, cajaID uuid.UUID, usuarios []uuid.UUID) error {
	if err := tx.Where("caja_id = ?", cajaID).Delete(&cajadomain.CajaUsuario{}).Error; err != nil {
		return err
	}
	unicos := map[uuid.UUID]bool{}
	filas := []cajadomain.CajaUsuario{}
	for _, usuario := range usuarios {
		if !unicos[usuario] {
			unicos[usuario] = true
			filas = append(filas, cajadomain.CajaUsuario{CajaID: cajaID, UsuarioID: usuario})
		}
	}
	if len(filas) == 0 {
		return nil
	}
	var miembros int64
	if err := tx.Table("membresias_negocio").Where("negocio_id = ? AND estado = 'activo' AND usuario_id IN ?", negocioID, usuarios).Count(&miembros).Error; err != nil {
		return err
	}
	if int(miembros) != len(filas) {
		return cajaapp.ErrPersonaInvalida
	}
	return tx.Create(&filas).Error
}

func nombreRepetido(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return cajaapp.ErrNombreRepetido
	}
	return err
}

func bloquearCaja(tx *gorm.DB, a cajaapp.Acceso, cajaID uuid.UUID) (cajadomain.Caja, error) {
	var filas []cajadomain.Caja
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND negocio_id = ? AND sucursal_id IN ?", cajaID, a.NegocioID, a.Sucursales).Limit(1).Find(&filas).Error; err != nil {
		return cajadomain.Caja{}, err
	}
	if len(filas) == 0 {
		return cajadomain.Caja{}, cajaapp.ErrCajaNoEncontrada
	}
	return filas[0], nil
}

func tieneSesionAbierta(tx *gorm.DB, cajaID uuid.UUID) (bool, error) {
	var abiertas int64
	err := tx.Model(&cajadomain.Sesion{}).Where("caja_id = ? AND estado = ?", cajaID, cajadomain.EstadoAbierta).Count(&abiertas).Error
	return abiertas > 0, err
}

// Abrir deja el fondo. Sin caja elegida usa la única de la sucursal o crea «Caja 1» si aún no hay ninguna.
func (r *Repository) Abrir(a cajaapp.Acceso, sucursalID uuid.UUID, cajaID *uuid.UUID, fondo domain.Centavos) (cajadomain.Sesion, error) {
	var sesion cajadomain.Sesion
	err := r.db.Transaction(func(tx *gorm.DB) error {
		if cajaID == nil {
			// La fila de la sucursal serializa dos primeras aperturas simultáneas.
			if err := tx.Exec(`SELECT id FROM sucursales WHERE id = ? FOR UPDATE`, sucursalID).Error; err != nil {
				return err
			}
			var cajas []cajadomain.Caja
			if err := tx.Where("negocio_id = ? AND sucursal_id = ?", a.NegocioID, sucursalID).Find(&cajas).Error; err != nil {
				return err
			}
			switch len(cajas) {
			case 0:
				primera := cajadomain.Caja{NegocioID: a.NegocioID, SucursalID: sucursalID, Nombre: "Caja 1", FondoSugerido: fondo, Activa: true}
				if err := tx.Create(&primera).Error; err != nil {
					return err
				}
				cajaID = &primera.ID
			case 1:
				cajaID = &cajas[0].ID
			default:
				return cajaapp.ErrElegirCaja
			}
		}
		item, err := bloquearCaja(tx, a, *cajaID)
		if err != nil {
			return err
		}
		if item.SucursalID != sucursalID {
			return cajaapp.ErrCajaNoEncontrada
		}
		if !item.Activa {
			return cajaapp.ErrCajaInactiva
		}
		abierta, err := tieneSesionAbierta(tx, item.ID)
		if err != nil {
			return err
		}
		if abierta {
			return cajaapp.ErrCajaAbierta
		}
		sesion = cajadomain.Sesion{NegocioID: a.NegocioID, CajaID: item.ID, SucursalID: item.SucursalID, Estado: cajadomain.EstadoAbierta,
			Fondo: fondo, Esperado: fondo, AbiertaPorUsuarioID: a.UsuarioID, AbiertaEn: time.Now().UTC()}
		return tx.Create(&sesion).Error
	})
	if err != nil {
		return cajadomain.Sesion{}, err
	}
	return r.Obtener(a, sesion.ID)
}

// sesiones limita a las sucursales del usuario y, si no administra, a las cajas que puede usar.
func sesiones(db *gorm.DB, a cajaapp.Acceso) *gorm.DB {
	consulta := db.Model(&cajadomain.Sesion{}).Where("caja_sesiones.negocio_id = ? AND caja_sesiones.sucursal_id IN ?", a.NegocioID, a.Sucursales)
	if !a.Administra {
		consulta = consulta.Where(`(NOT EXISTS (SELECT 1 FROM caja_usuarios cu WHERE cu.caja_id = caja_sesiones.caja_id)
			OR EXISTS (SELECT 1 FROM caja_usuarios cu WHERE cu.caja_id = caja_sesiones.caja_id AND cu.usuario_id = ?))`, a.UsuarioID)
	}
	return consulta
}

func (r *Repository) Abiertas(a cajaapp.Acceso) ([]cajadomain.Sesion, error) {
	items := []cajadomain.Sesion{}
	if err := sesiones(r.db, a).Where("estado = ?", cajadomain.EstadoAbierta).Order("abierta_en").Find(&items).Error; err != nil {
		return nil, err
	}
	return items, r.completar(items, true)
}

func (r *Repository) Obtener(a cajaapp.Acceso, sesionID uuid.UUID) (cajadomain.Sesion, error) {
	var items []cajadomain.Sesion
	if err := sesiones(r.db, a).Where("id = ?", sesionID).Limit(1).Find(&items).Error; err != nil {
		return cajadomain.Sesion{}, err
	}
	if len(items) == 0 {
		return cajadomain.Sesion{}, cajaapp.ErrSesionNoEncontrada
	}
	return items[0], r.completar(items, true)
}

func (r *Repository) Cortes(a cajaapp.Acceso, periodo domain.Periodo) ([]cajadomain.Sesion, error) {
	items := []cajadomain.Sesion{}
	desde, hasta, err := infrastructure.LimitesPeriodo(r.db, a.NegocioID, periodo)
	if err != nil {
		return nil, err
	}
	if err := sesiones(r.db, a).Where("estado = ? AND cerrada_en >= ? AND cerrada_en < ?", cajadomain.EstadoCerrada, desde, hasta).Order("cerrada_en DESC").Find(&items).Error; err != nil {
		return nil, err
	}
	return items, r.completar(items, false)
}

// bloquearSesion toma la sesión abierta en exclusiva: las ventas la bloquean compartida y esperan.
func bloquearSesion(tx *gorm.DB, a cajaapp.Acceso, sesionID uuid.UUID) (cajadomain.Sesion, error) {
	var items []cajadomain.Sesion
	if err := sesiones(tx, a).Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ?", sesionID).Limit(1).Find(&items).Error; err != nil {
		return cajadomain.Sesion{}, err
	}
	if len(items) == 0 {
		return cajadomain.Sesion{}, cajaapp.ErrSesionNoEncontrada
	}
	if items[0].Estado != cajadomain.EstadoAbierta {
		return cajadomain.Sesion{}, cajaapp.ErrCajaCerrada
	}
	return items[0], sumar(tx, &items[0])
}

// sumar calcula ventas y movimientos de una sesión abierta.
func sumar(db *gorm.DB, sesion *cajadomain.Sesion) error {
	var totales struct{ Ventas, Entradas, Salidas int64 }
	if err := db.Raw(`SELECT
		(SELECT COALESCE(SUM(total_centavos), 0) FROM ventas WHERE caja_sesion_id = @sesion AND estado = 'PAGADA' AND forma_pago = 'EFECTIVO') AS ventas,
		(SELECT COALESCE(SUM(importe_centavos), 0) FROM caja_movimientos WHERE sesion_id = @sesion AND tipo = 'ENTRADA') AS entradas,
		(SELECT COALESCE(SUM(importe_centavos), 0) FROM caja_movimientos WHERE sesion_id = @sesion AND tipo IN ('RETIRO', 'CANCELACION')) AS salidas`,
		map[string]any{"sesion": sesion.ID}).Scan(&totales).Error; err != nil {
		return err
	}
	sesion.VentasEfectivo, sesion.Entradas, sesion.Salidas = domain.Centavos(totales.Ventas), domain.Centavos(totales.Entradas), domain.Centavos(totales.Salidas)
	sesion.CalcularEsperado()
	return nil
}

func (r *Repository) Mover(a cajaapp.Acceso, sesionID uuid.UUID, movimiento cajadomain.Movimiento) (cajadomain.Sesion, error) {
	err := r.db.Transaction(func(tx *gorm.DB) error {
		sesion, err := bloquearSesion(tx, a, sesionID)
		if err != nil {
			return err
		}
		if movimiento.Tipo == cajadomain.MovimientoRetiro && movimiento.Importe > sesion.Esperado {
			return cajaapp.ErrRetiroExcede
		}
		movimiento.SesionID = sesionID
		return tx.Create(&movimiento).Error
	})
	if err != nil {
		return cajadomain.Sesion{}, err
	}
	return r.Obtener(a, sesionID)
}

func (r *Repository) Cerrar(a cajaapp.Acceso, sesionID uuid.UUID, contado domain.Centavos, nota *string) (cajadomain.Sesion, error) {
	err := r.db.Transaction(func(tx *gorm.DB) error {
		sesion, err := bloquearSesion(tx, a, sesionID)
		if err != nil {
			return err
		}
		ahora := time.Now().UTC()
		sesion.Contar(contado)
		sesion.Estado, sesion.Nota, sesion.CerradaEn, sesion.CerradaPorUsuarioID = cajadomain.EstadoCerrada, nota, &ahora, &a.UsuarioID
		return tx.Save(&sesion).Error
	})
	if err != nil {
		return cajadomain.Sesion{}, err
	}
	return r.Obtener(a, sesionID)
}

// completar agrega nombres y, en las abiertas, los importes al momento.
func (r *Repository) completar(items []cajadomain.Sesion, conMovimientos bool) error {
	if len(items) == 0 {
		return nil
	}
	usuarios, cajas, ids := []uuid.UUID{}, []uuid.UUID{}, []uuid.UUID{}
	for i := range items {
		if items[i].Estado == cajadomain.EstadoAbierta {
			if err := sumar(r.db, &items[i]); err != nil {
				return err
			}
		}
		ids, cajas, usuarios = append(ids, items[i].ID), append(cajas, items[i].CajaID), append(usuarios, items[i].AbiertaPorUsuarioID)
		if items[i].CerradaPorUsuarioID != nil {
			usuarios = append(usuarios, *items[i].CerradaPorUsuarioID)
		}
	}
	movimientos := []cajadomain.Movimiento{}
	if conMovimientos {
		if err := r.db.Where("sesion_id IN ?", ids).Order("creado_en DESC").Find(&movimientos).Error; err != nil {
			return err
		}
		for _, movimiento := range movimientos {
			usuarios = append(usuarios, movimiento.UsuarioID)
		}
	}
	var filas []struct {
		ID     uuid.UUID
		Nombre string
	}
	if err := r.db.Raw(`SELECT u.id, `+nombreUsuario+` AS nombre FROM usuarios u LEFT JOIN perfil_usuarios p ON p.usuario_id = u.id WHERE u.id IN ?
		UNION ALL SELECT id, nombre FROM cajas WHERE id IN ?`, usuarios, cajas).Scan(&filas).Error; err != nil {
		return err
	}
	nombres := make(map[uuid.UUID]string, len(filas))
	for _, fila := range filas {
		nombres[fila.ID] = fila.Nombre
	}
	for i := range items {
		items[i].Caja, items[i].AbiertaPor = nombres[items[i].CajaID], nombres[items[i].AbiertaPorUsuarioID]
		if items[i].CerradaPorUsuarioID != nil {
			items[i].CerradaPor = nombres[*items[i].CerradaPorUsuarioID]
		}
		for _, movimiento := range movimientos {
			if movimiento.SesionID == items[i].ID {
				movimiento.Usuario = nombres[movimiento.UsuarioID]
				items[i].Movimientos = append(items[i].Movimientos, movimiento)
			}
		}
	}
	return nil
}

func (r *Repository) SinCaja(a cajaapp.Acceso) (cajaapp.SinCaja, error) {
	var total struct {
		Ventas   int
		Efectivo int64
	}
	desde, hasta, err := infrastructure.LimitesPeriodo(r.db, a.NegocioID, domain.Periodo{Nombre: "hoy"})
	if err != nil {
		return cajaapp.SinCaja{}, err
	}
	err = r.db.Raw(`SELECT COUNT(*) AS ventas, COALESCE(SUM(total_centavos), 0) AS efectivo FROM ventas
		WHERE negocio_id = ? AND sucursal_id IN ? AND caja_sesion_id IS NULL AND estado = 'PAGADA' AND forma_pago = 'EFECTIVO' AND creado_en >= ? AND creado_en < ?`,
		a.NegocioID, a.Sucursales, desde, hasta).Scan(&total).Error
	return cajaapp.SinCaja{Ventas: total.Ventas, Efectivo: domain.Centavos(total.Efectivo)}, err
}

func (r *Repository) Lugar(negocioID uuid.UUID) (map[uuid.UUID]string, *time.Location, error) {
	var filas []struct {
		ID     uuid.UUID
		Nombre string
	}
	if err := r.db.Raw(`SELECT id, nombre FROM sucursales WHERE negocio_id = ?`, negocioID).Scan(&filas).Error; err != nil {
		return nil, nil, err
	}
	sucursales := make(map[uuid.UUID]string, len(filas))
	for _, fila := range filas {
		sucursales[fila.ID] = fila.Nombre
	}
	var zona string
	if err := r.db.Raw(`SELECT `+infrastructure.ZonaNegocio+` FROM negocios n WHERE n.id = ?`, negocioID).Scan(&zona).Error; err != nil {
		return nil, nil, err
	}
	lugar, err := time.LoadLocation(zona)
	return sucursales, lugar, err
}
