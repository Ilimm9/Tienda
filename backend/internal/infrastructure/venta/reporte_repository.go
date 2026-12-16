package venta

import (
	"database/sql"

	ventaapp "tienda/backend/internal/application/venta"
	"tienda/backend/internal/domain"
	ventadomain "tienda/backend/internal/domain/venta"
	"tienda/backend/internal/infrastructure"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	nombrePersona = `COALESCE(NULLIF(btrim(COALESCE(p.nombres, '') || ' ' || COALESCE(p.primer_apellido, '')), ''), u.correo)`
	// utilidadLinea es nula cuando la línea se vendió sin costo conocido.
	utilidadLinea   = `(l.importe_centavos - round(l.costo_unitario_centavos * COALESCE(l.cantidad_milesimas / 1000.0, l.cantidad))::bigint)`
	ventasDelFiltro = `v.negocio_id = @negocio AND v.sucursal_id IN @sucursales AND v.creado_en >= @desde AND v.creado_en < @hasta`
)

// Reporte lee todo en la misma foto de la base para que personas, productos y tickets sumen igual.
func (r *Repository) Reporte(negocioID uuid.UUID, sucursales []uuid.UUID, periodo domain.Periodo, conTickets bool) (ventaapp.Reporte, []ventaapp.TicketReporte, error) {
	reporte := ventaapp.Reporte{Personas: []ventaapp.PersonaReporte{}}
	tickets := []ventaapp.TicketReporte{}
	err := r.db.Transaction(func(tx *gorm.DB) error {
		var err error
		if reporte.Desde, reporte.Hasta, err = infrastructure.LimitesPeriodo(tx, negocioID, periodo); err != nil {
			return err
		}
		filtro := map[string]any{"negocio": negocioID, "sucursales": sucursales, "desde": reporte.Desde, "hasta": reporte.Hasta}
		var personas []struct {
			UsuarioID                                 uuid.UUID
			Nombre                                    string
			Tickets, Piezas, Cancelaciones            int
			Vendido, Efectivo, Tarjeta, Transferencia int64
		}
		if err := tx.Raw(`SELECT v.usuario_id, `+nombrePersona+` AS nombre,
				COUNT(*) FILTER (WHERE v.estado = 'PAGADA') AS tickets,
				COALESCE(SUM(v.piezas) FILTER (WHERE v.estado = 'PAGADA'), 0) AS piezas,
				COUNT(*) FILTER (WHERE v.estado = 'CANCELADA') AS cancelaciones,
				COALESCE(SUM(v.total_centavos) FILTER (WHERE v.estado = 'PAGADA'), 0) AS vendido,
				COALESCE(SUM(v.total_centavos) FILTER (WHERE v.estado = 'PAGADA' AND v.forma_pago = 'EFECTIVO'), 0) AS efectivo,
				COALESCE(SUM(v.total_centavos) FILTER (WHERE v.estado = 'PAGADA' AND v.forma_pago = 'TARJETA'), 0) AS tarjeta,
				COALESCE(SUM(v.total_centavos) FILTER (WHERE v.estado = 'PAGADA' AND v.forma_pago = 'TRANSFERENCIA'), 0) AS transferencia
			FROM ventas v JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN perfil_usuarios p ON p.usuario_id = u.id
			WHERE `+ventasDelFiltro+` GROUP BY v.usuario_id, 2 ORDER BY vendido DESC, nombre`, filtro).Scan(&personas).Error; err != nil {
			return err
		}
		posicion := make(map[uuid.UUID]int, len(personas))
		for i, p := range personas {
			posicion[p.UsuarioID] = i
			reporte.Personas = append(reporte.Personas, ventaapp.PersonaReporte{UsuarioID: p.UsuarioID, Nombre: p.Nombre, Productos: []ventaapp.ProductoReporte{},
				TotalesReporte: ventaapp.TotalesReporte{Tickets: p.Tickets, Piezas: p.Piezas, Cancelaciones: p.Cancelaciones,
					Vendido: ventadomain.Centavos(p.Vendido), Efectivo: ventadomain.Centavos(p.Efectivo),
					Tarjeta: ventadomain.Centavos(p.Tarjeta), Transferencia: ventadomain.Centavos(p.Transferencia)}})
		}
		// El nombre es el del ticket más reciente: un producto renombrado no se parte en dos.
		var productos []struct {
			UsuarioID, ProductoNegocioID uuid.UUID
			Nombre                       string
			VentaPor                     string
			Cantidad                     domain.Cantidad
			Vendido                      int64
			Utilidad                     *int64
		}
		if err := tx.Raw(`SELECT v.usuario_id, l.producto_negocio_id, (array_agg(l.nombre ORDER BY v.creado_en DESC))[1] AS nombre,
				l.venta_por, SUM(COALESCE(l.cantidad_milesimas, l.cantidad * 1000))::bigint AS cantidad, SUM(l.importe_centavos) AS vendido, SUM(`+utilidadLinea+`) AS utilidad
			FROM ventas v JOIN venta_lineas l ON l.venta_id = v.id
			WHERE v.estado = 'PAGADA' AND `+ventasDelFiltro+`
			GROUP BY v.usuario_id, l.producto_negocio_id, l.venta_por ORDER BY vendido DESC, nombre`, filtro).Scan(&productos).Error; err != nil {
			return err
		}
		for _, p := range productos {
			persona := &reporte.Personas[posicion[p.UsuarioID]]
			utilidad := centavosOpcionales(p.Utilidad)
			persona.Productos = append(persona.Productos, ventaapp.ProductoReporte{ProductoNegocioID: p.ProductoNegocioID, Nombre: p.Nombre,
				VentaPor: p.VentaPor, Cantidad: p.Cantidad, Vendido: ventadomain.Centavos(p.Vendido), Utilidad: utilidad})
			persona.SumarMedida(p.VentaPor, p.Cantidad)
			if utilidad != nil {
				if persona.Utilidad == nil {
					persona.Utilidad = new(ventadomain.Centavos)
				}
				*persona.Utilidad += *utilidad
			}
		}
		if !conTickets {
			return nil
		}
		return tx.Raw(`SELECT v.folio, v.creado_en AT TIME ZONE `+zonaNegocio+` AS fecha, s.nombre AS sucursal, `+nombrePersona+` AS atendio,
				v.estado, v.forma_pago, v.piezas, v.total_centavos AS total, COALESCE(v.motivo_cancelacion, '') AS motivo_cancelacion,
				CASE WHEN v.estado = 'PAGADA' THEN (SELECT SUM(`+utilidadLinea+`) FROM venta_lineas l WHERE l.venta_id = v.id) END AS utilidad
			FROM ventas v JOIN negocios n ON n.id = v.negocio_id JOIN sucursales s ON s.id = v.sucursal_id
			JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN perfil_usuarios p ON p.usuario_id = u.id
			WHERE `+ventasDelFiltro+` ORDER BY v.creado_en, v.numero`, filtro).Scan(&tickets).Error
	}, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	return reporte, tickets, err
}

func centavosOpcionales(valor *int64) *ventadomain.Centavos {
	if valor == nil {
		return nil
	}
	centavos := ventadomain.Centavos(*valor)
	return &centavos
}
