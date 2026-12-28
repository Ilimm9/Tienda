// Package tablero lee las cifras del inicio. Solo consulta; no escribe en ninguna tabla.
package tablero

import (
	"database/sql"
	"sort"
	"time"

	tableroapp "tienda/backend/internal/application/tablero"
	"tienda/backend/internal/domain"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	nombrePersona = `COALESCE(NULLIF(btrim(COALESCE(pu.nombres, '') || ' ' || COALESCE(pu.primer_apellido, '')), ''), u.correo, '')`
	nombreOferta  = `COALESCE(p.nombre, vp.nombre) || COALESCE(' · ' || pv.clave, '')`
	ventaPor      = `COALESCE(p.venta_por, vp.venta_por, 'PIEZA')`
	unirOferta    = ` LEFT JOIN productos p ON p.id = pn.producto_id
		LEFT JOIN producto_variantes pv ON pv.id = pn.producto_variante_id
		LEFT JOIN productos vp ON vp.id = pv.producto_id `
	// utilidadLinea es la misma regla del reporte de ventas: nula si la línea se vendió sin costo conocido.
	utilidadLinea = `(l.importe_centavos - round(l.costo_unitario_centavos * COALESCE(l.cantidad_milesimas / 1000.0, l.cantidad))::bigint)`
	cantidadLinea = `COALESCE(l.cantidad_milesimas, l.cantidad * 1000)`
	ventasPagadas = `v.negocio_id = @negocio AND v.sucursal_id = @sucursal AND v.estado = 'PAGADA'`
	// utilidadVenta suma la utilidad de cada venta; nula si ninguna línea tiene costo.
	utilidadVenta = ` LEFT JOIN LATERAL (SELECT SUM(` + utilidadLinea + `) AS utilidad FROM venta_lineas l WHERE l.venta_id = v.id) uv ON TRUE `
	formatoHora   = "2006-01-02 15"
	formatoDia    = "2006-01-02"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

func (r *Repository) Zona(negocioID uuid.UUID) (*time.Location, error) {
	var zona string
	if err := r.db.Raw(`SELECT COALESCE(NULLIF(zona_horaria, ''), 'America/Mexico_City') FROM negocios WHERE id = ?`, negocioID).Scan(&zona).Error; err != nil {
		return nil, err
	}
	if zona == "" {
		zona = "America/Mexico_City"
	}
	return time.LoadLocation(zona)
}

func leer(db *gorm.DB, hacer func(tx *gorm.DB) error) error {
	return db.Transaction(hacer, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
}

func centavos(valor *int64) *domain.Centavos {
	if valor == nil {
		return nil
	}
	c := domain.Centavos(*valor)
	return &c
}

type cubeta struct {
	Clave    string
	Vendido  int64
	Tickets  int
	Utilidad *int64
}

// cubetas suma ventas por hora local en [desde, hasta); la clave es «AAAA-MM-DD HH».
func cubetas(tx *gorm.DB, filtro map[string]any, extra string) (map[string]cubeta, error) {
	var filas []cubeta
	err := tx.Raw(`SELECT to_char(v.creado_en AT TIME ZONE @zona, 'YYYY-MM-DD HH24') AS clave,
			SUM(v.total_centavos) AS vendido, COUNT(*) AS tickets, SUM(uv.utilidad) AS utilidad
		FROM ventas v`+utilidadVenta+`
		WHERE `+ventasPagadas+extra+` AND v.creado_en >= @desde_cubetas AND v.creado_en < @hasta
		GROUP BY 1`, filtro).Scan(&filas).Error
	porClave := make(map[string]cubeta, len(filas))
	for _, f := range filas {
		porClave[f.Clave] = f
	}
	return porClave, err
}

func (r *Repository) Administrador(negocioID, sucursalID uuid.UUID, ventana tableroapp.Ventana, alcance tableroapp.Alcance) (tableroapp.Administrador, error) {
	zona := ventana.Hasta.Location()
	hoy := tableroapp.Medianoche(ventana.Hasta)
	inicioHoras := hoy.AddDate(0, 0, -tableroapp.DiasHistorial)
	inicioSemana := hoy.AddDate(0, 0, -6)
	desdeCubetas := ventana.ADesde
	if inicioHoras.Before(desdeCubetas) {
		desdeCubetas = inicioHoras
	}
	filtro := map[string]any{"negocio": negocioID, "sucursal": sucursalID, "zona": zona.String(),
		"desde": ventana.Desde, "hasta": ventana.Hasta, "adesde": ventana.ADesde, "ahasta": ventana.AHasta,
		"desde_cubetas": desdeCubetas, "hace_movimiento": ventana.Hasta.AddDate(0, 0, -tableroapp.DiasSinMovimiento),
		"hoy": hoy.Format(formatoDia), "semana": inicioSemana.Format(formatoDia), "costos": alcance.VerCostos,
		"hace_corte": ventana.Hasta.AddDate(0, 0, -7), "limite": tableroapp.MaxProductos}
	t := tableroapp.Administrador{Desde: ventana.Desde, Hasta: ventana.Hasta, Tendencia: []tableroapp.Punto{}, Semana: []tableroapp.DiaSemana{},
		Vendidos: []tableroapp.ProductoCifra{}, SinMovimiento: []tableroapp.ProductoQuieto{}, Horas: []tableroapp.Hora{}, Personas: []tableroapp.Persona{}}
	err := leer(r.db, func(tx *gorm.DB) error {
		var cifras struct {
			Vendido, AVendido   int64
			Tickets, ATickets   int
			Utilidad, AUtilidad *int64
		}
		if err := tx.Raw(`SELECT
				COALESCE(SUM(v.total_centavos) FILTER (WHERE v.creado_en >= @desde), 0) AS vendido,
				COUNT(*) FILTER (WHERE v.creado_en >= @desde) AS tickets,
				SUM(uv.utilidad) FILTER (WHERE v.creado_en >= @desde) AS utilidad,
				COALESCE(SUM(v.total_centavos) FILTER (WHERE v.creado_en < @ahasta), 0) AS a_vendido,
				COUNT(*) FILTER (WHERE v.creado_en < @ahasta) AS a_tickets,
				SUM(uv.utilidad) FILTER (WHERE v.creado_en < @ahasta) AS a_utilidad
			FROM ventas v`+utilidadVenta+`
			WHERE `+ventasPagadas+` AND v.creado_en >= @adesde AND v.creado_en < @hasta`, filtro).Scan(&cifras).Error; err != nil {
			return err
		}
		t.Actual = tableroapp.Cifras{Vendido: domain.Centavos(cifras.Vendido), Tickets: cifras.Tickets, Utilidad: centavos(cifras.Utilidad)}
		t.Anterior = tableroapp.Cifras{Vendido: domain.Centavos(cifras.AVendido), Tickets: cifras.ATickets, Utilidad: centavos(cifras.AUtilidad)}

		horas, err := cubetas(tx, filtro, "")
		if err != nil {
			return err
		}
		t.Tendencia = tendencia(horas, ventana)
		t.Horas = mapaHoras(horas, inicioHoras, hoy, zona)

		compras := map[string]int64{}
		if alcance.Compras {
			var filas []struct {
				Fecha string
				Total int64
			}
			if err := tx.Raw(`SELECT to_char(c.fecha_recepcion, 'YYYY-MM-DD') AS fecha, round(SUM(c.total) * 100)::bigint AS total
				FROM compras_proveedor c WHERE c.negocio_id = @negocio AND c.sucursal_id = @sucursal AND c.estado = 'ACTIVA'
					AND c.fecha_recepcion BETWEEN CAST(@semana AS date) AND CAST(@hoy AS date)
				GROUP BY 1`, filtro).Scan(&filas).Error; err != nil {
				return err
			}
			for _, f := range filas {
				compras[f.Fecha] = f.Total
			}
		}
		for dia := inicioSemana; !dia.After(hoy); dia = dia.AddDate(0, 0, 1) {
			fecha := dia.Format(formatoDia)
			punto := tableroapp.DiaSemana{Fecha: fecha}
			for h := 0; h < 24; h++ {
				punto.Ventas += domain.Centavos(horas[horaClave(dia, h)].Vendido)
			}
			if alcance.Compras {
				total := domain.Centavos(compras[fecha])
				punto.Compras = &total
			}
			t.Semana = append(t.Semana, punto)
		}

		if err := r.productos(tx, filtro, &t); err != nil {
			return err
		}
		if err := tx.Raw(`SELECT q.*, (SELECT MAX(v.creado_en) FROM ventas v JOIN venta_lineas l ON l.venta_id = v.id
				WHERE `+ventasPagadas+` AND l.producto_negocio_id = q.producto_negocio_id) AS ultima_venta
			FROM (SELECT pn.id AS producto_negocio_id, `+nombreOferta+` AS nombre, `+ventaPor+` AS venta_por,
					round(i.stock_actual * 1000)::bigint AS existencia,
					CASE WHEN ps.costo_vigente > 0 THEN round(i.stock_actual * ps.costo_vigente * 100)::bigint END AS valor
				FROM inventario_sucursal i
				JOIN producto_negocio pn ON pn.id = i.producto_negocio_id AND pn.negocio_id = @negocio AND pn.activo`+unirOferta+`
				LEFT JOIN precios_sucursal ps ON ps.producto_negocio_id = pn.id AND ps.sucursal_id = i.sucursal_id
				WHERE i.sucursal_id = @sucursal AND i.stock_actual > 0 AND i.creado_en < @hace_movimiento
					AND COALESCE(p.activo, vp.activo AND pv.activo) = TRUE
					AND NOT EXISTS (SELECT 1 FROM ventas v JOIN venta_lineas l ON l.venta_id = v.id
						WHERE `+ventasPagadas+` AND l.producto_negocio_id = pn.id AND v.creado_en >= @hace_movimiento)
				ORDER BY CASE WHEN @costos THEN COALESCE(i.stock_actual * ps.costo_vigente, 0) END DESC NULLS LAST, i.stock_actual DESC, nombre
				LIMIT @limite) q`, filtro).Scan(&t.SinMovimiento).Error; err != nil {
			return err
		}
		if err := tx.Raw(`SELECT v.usuario_id, `+nombrePersona+` AS nombre, COUNT(*) AS tickets, SUM(v.total_centavos) AS vendido
			FROM ventas v JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN perfil_usuarios pu ON pu.usuario_id = u.id
			WHERE `+ventasPagadas+` AND v.creado_en >= @desde AND v.creado_en < @hasta
			GROUP BY v.usuario_id, 2 ORDER BY vendido DESC, nombre`, filtro).Scan(&t.Personas).Error; err != nil {
			return err
		}
		if alcance.Mermas {
			if err := r.mermas(tx, filtro, &t); err != nil {
				return err
			}
		}
		if alcance.Caja {
			if err := r.cajas(tx, filtro, &t); err != nil {
				return err
			}
		}
		if alcance.Precios {
			var pendientes int
			if err := tx.Raw(`SELECT COUNT(*) FROM propuestas_costo_precio WHERE negocio_id = @negocio AND sucursal_id = @sucursal AND estado = 'PENDIENTE'`,
				filtro).Scan(&pendientes).Error; err != nil {
				return err
			}
			t.PorValidar = &pendientes
		}
		if alcance.Compras {
			return r.lotes(tx, filtro, hoy, &t)
		}
		return nil
	})
	return t, err
}

func horaClave(dia time.Time, hora int) string {
	return time.Date(dia.Year(), dia.Month(), dia.Day(), hora, 0, 0, 0, dia.Location()).Format(formatoHora)
}

// tendencia es por hora en el periodo «hoy» y por día en los demás.
func tendencia(horas map[string]cubeta, ventana tableroapp.Ventana) []tableroapp.Punto {
	puntos := []tableroapp.Punto{}
	sumar := func(punto *tableroapp.Punto, c cubeta) {
		punto.Vendido += domain.Centavos(c.Vendido)
		punto.Tickets += c.Tickets
		if c.Utilidad != nil {
			if punto.Utilidad == nil {
				punto.Utilidad = new(domain.Centavos)
			}
			*punto.Utilidad += domain.Centavos(*c.Utilidad)
		}
	}
	if ventana.Dias == 1 {
		for h := 0; h <= ventana.Hasta.Hour(); h++ {
			punto := tableroapp.Punto{Inicio: time.Date(ventana.Desde.Year(), ventana.Desde.Month(), ventana.Desde.Day(), h, 0, 0, 0, ventana.Desde.Location())}
			sumar(&punto, horas[horaClave(ventana.Desde, h)])
			puntos = append(puntos, punto)
		}
		return puntos
	}
	for dia := ventana.Desde; !dia.After(ventana.Hasta); dia = dia.AddDate(0, 0, 1) {
		punto := tableroapp.Punto{Inicio: dia}
		for h := 0; h < 24; h++ {
			sumar(&punto, horas[horaClave(dia, h)])
		}
		puntos = append(puntos, punto)
	}
	return puntos
}

// mapaHoras promedia cada día de la semana y hora de los días completos entre `desde` y `hasta`.
func mapaHoras(horas map[string]cubeta, desde, hasta time.Time, zona *time.Location) []tableroapp.Hora {
	var sumas [7][24]int64
	var dias [7]int64
	for dia := desde; dia.Before(hasta); dia = dia.AddDate(0, 0, 1) {
		dias[dia.Weekday()]++
	}
	hay := false
	for clave, c := range horas {
		instante, err := time.ParseInLocation(formatoHora, clave, zona)
		if err != nil || instante.Before(desde) || !instante.Before(hasta) {
			continue
		}
		sumas[instante.Weekday()][instante.Hour()] += c.Vendido
		hay = true
	}
	resultado := []tableroapp.Hora{}
	if !hay {
		return resultado
	}
	for d := 0; d < 7; d++ {
		for h := 0; h < 24; h++ {
			if sumas[d][h] == 0 || dias[d] == 0 {
				continue
			}
			resultado = append(resultado, tableroapp.Hora{Dia: d, Hora: h, Promedio: domain.Centavos((sumas[d][h] + dias[d]/2) / dias[d])})
		}
	}
	return resultado
}

func (r *Repository) productos(tx *gorm.DB, filtro map[string]any, t *tableroapp.Administrador) error {
	var filas []struct {
		ProductoNegocioID uuid.UUID
		Nombre, VentaPor  string
		Cantidad          domain.Cantidad
		Importe           int64
		Utilidad          *int64
	}
	// El nombre es el del ticket más reciente: un producto renombrado no se parte en dos.
	if err := tx.Raw(`SELECT l.producto_negocio_id, (array_agg(l.nombre ORDER BY v.creado_en DESC))[1] AS nombre, l.venta_por,
			SUM(`+cantidadLinea+`)::bigint AS cantidad, SUM(l.importe_centavos) AS importe, SUM(`+utilidadLinea+`) AS utilidad
		FROM ventas v JOIN venta_lineas l ON l.venta_id = v.id
		WHERE `+ventasPagadas+` AND v.creado_en >= @desde AND v.creado_en < @hasta
		GROUP BY l.producto_negocio_id, l.venta_por`, filtro).Scan(&filas).Error; err != nil {
		return err
	}
	cifra := func(i int, importe int64) tableroapp.ProductoCifra {
		f := filas[i]
		return tableroapp.ProductoCifra{ProductoNegocioID: f.ProductoNegocioID, Nombre: f.Nombre, VentaPor: f.VentaPor, Cantidad: f.Cantidad, Importe: domain.Centavos(importe)}
	}
	orden := make([]int, len(filas))
	for i := range orden {
		orden[i] = i
	}
	sort.SliceStable(orden, func(a, b int) bool {
		if filas[orden[a]].Importe != filas[orden[b]].Importe {
			return filas[orden[a]].Importe > filas[orden[b]].Importe
		}
		return filas[orden[a]].Nombre < filas[orden[b]].Nombre
	})
	for _, i := range orden[:min(len(orden), tableroapp.MaxProductos)] {
		t.Vendidos = append(t.Vendidos, cifra(i, filas[i].Importe))
	}
	sort.SliceStable(orden, func(a, b int) bool {
		ua, ub := filas[orden[a]].Utilidad, filas[orden[b]].Utilidad
		if ua == nil || ub == nil {
			return ub == nil && ua != nil
		}
		if *ua != *ub {
			return *ua > *ub
		}
		return filas[orden[a]].Nombre < filas[orden[b]].Nombre
	})
	t.Ganancia = []tableroapp.ProductoCifra{}
	for _, i := range orden {
		if filas[i].Utilidad == nil || *filas[i].Utilidad <= 0 || len(t.Ganancia) == tableroapp.MaxProductos {
			break
		}
		t.Ganancia = append(t.Ganancia, cifra(i, *filas[i].Utilidad))
	}
	return nil
}

func (r *Repository) mermas(tx *gorm.DB, filtro map[string]any, t *tableroapp.Administrador) error {
	var resumen struct {
		Registros int
		Perdido   *int64
	}
	desde := ` FROM movimientos_inventario m JOIN producto_negocio pn ON pn.id = m.producto_negocio_id AND pn.negocio_id = @negocio
		WHERE m.sucursal_id = @sucursal AND m.tipo = 'MERMA' AND m.creado_en >= @desde AND m.creado_en < @hasta`
	if err := tx.Raw(`SELECT COUNT(*) AS registros, SUM(round(-m.cantidad::numeric * m.costo_unitario * 100))::bigint AS perdido`+desde, filtro).
		Scan(&resumen).Error; err != nil {
		return err
	}
	mermas := &tableroapp.Mermas{Registros: resumen.Registros, Perdido: centavos(resumen.Perdido)}
	if resumen.Registros > 0 {
		var mayor []tableroapp.MermaMayor
		if err := tx.Raw(`SELECT `+nombreOferta+` AS producto, COALESCE(m.referencia, 'PIEZA') AS venta_por, round(-m.cantidad * 1000)::bigint AS cantidad
			FROM movimientos_inventario m JOIN producto_negocio pn ON pn.id = m.producto_negocio_id AND pn.negocio_id = @negocio`+unirOferta+`
			WHERE m.sucursal_id = @sucursal AND m.tipo = 'MERMA' AND m.creado_en >= @desde AND m.creado_en < @hasta
			ORDER BY CASE WHEN @costos THEN -m.cantidad::numeric * m.costo_unitario END DESC NULLS LAST, -m.cantidad DESC, m.creado_en DESC
			LIMIT 1`, filtro).Scan(&mayor).Error; err != nil {
			return err
		}
		if len(mayor) > 0 {
			mermas.Mayor = &mayor[0]
		}
	}
	t.Mermas = mermas
	return nil
}

func (r *Repository) cajas(tx *gorm.DB, filtro map[string]any, t *tableroapp.Administrador) error {
	var faltantes []tableroapp.Faltante
	if err := tx.Raw(`SELECT c.nombre AS caja, `+nombrePersona+` AS persona, s.diferencia_centavos AS diferencia, s.cerrada_en
		FROM caja_sesiones s JOIN cajas c ON c.id = s.caja_id
		LEFT JOIN usuarios u ON u.id = COALESCE(s.cerrada_por_usuario_id, s.abierta_por_usuario_id) LEFT JOIN perfil_usuarios pu ON pu.usuario_id = u.id
		WHERE s.negocio_id = @negocio AND s.sucursal_id = @sucursal AND s.estado = 'CERRADA' AND s.diferencia_centavos < 0 AND s.cerrada_en >= @hace_corte
		ORDER BY s.cerrada_en DESC LIMIT 1`, filtro).Scan(&faltantes).Error; err != nil {
		return err
	}
	if len(faltantes) > 0 {
		t.Faltante = &faltantes[0]
	}
	t.Cajas = []tableroapp.CajaAbierta{}
	// El esperado se calcula igual que en Caja: fondo + ventas en efectivo + entradas − retiros y devoluciones.
	return tx.Raw(`SELECT c.nombre AS caja, `+nombrePersona+` AS persona, s.abierta_en,
			s.fondo_centavos
			+ (SELECT COALESCE(SUM(v.total_centavos), 0) FROM ventas v WHERE v.caja_sesion_id = s.id AND v.estado = 'PAGADA' AND v.forma_pago = 'EFECTIVO')
			+ (SELECT COALESCE(SUM(m.importe_centavos), 0) FROM caja_movimientos m WHERE m.sesion_id = s.id AND m.tipo = 'ENTRADA')
			- (SELECT COALESCE(SUM(m.importe_centavos), 0) FROM caja_movimientos m WHERE m.sesion_id = s.id AND m.tipo IN ('RETIRO', 'CANCELACION')) AS esperado
		FROM caja_sesiones s JOIN cajas c ON c.id = s.caja_id
		LEFT JOIN usuarios u ON u.id = s.abierta_por_usuario_id LEFT JOIN perfil_usuarios pu ON pu.usuario_id = u.id
		WHERE s.negocio_id = @negocio AND s.sucursal_id = @sucursal AND s.estado = 'ABIERTA'
		ORDER BY c.nombre`, filtro).Scan(&t.Cajas).Error
}

// lotes lee la caducidad como fecha: la compra la guarda a medianoche UTC del día capturado.
func (r *Repository) lotes(tx *gorm.DB, filtro map[string]any, hoy time.Time, t *tableroapp.Administrador) error {
	base := ` FROM lotes l JOIN producto_negocio pn ON pn.id = l.producto_negocio_id AND pn.negocio_id = @negocio
		WHERE l.sucursal_id = @sucursal AND l.activo AND l.fecha_caducidad IS NOT NULL`
	if err := tx.Raw(`SELECT EXISTS (SELECT 1`+base+`)`, filtro).Scan(&t.ConCaducidades).Error; err != nil || !t.ConCaducidades {
		return err
	}
	var filas []struct {
		ID         uuid.UUID
		Producto   string
		NumeroLote *string
		VentaPor   string
		Recibido   domain.Cantidad
		Proveedor  *string
		Caducidad  string
	}
	limites := map[string]any{"cad_desde": hoy.AddDate(0, 0, -tableroapp.DiasCaducidad).Format(formatoDia), "cad_hasta": hoy.AddDate(0, 0, tableroapp.DiasCaducidad).Format(formatoDia)}
	for k, v := range filtro {
		if _, ok := limites[k]; !ok {
			limites[k] = v
		}
	}
	if err := tx.Raw(`SELECT l.id, `+nombreOferta+` AS producto, l.numero_lote, `+ventaPor+` AS venta_por,
			round(l.cantidad_inicial * 1000)::bigint AS recibido, pr.nombre AS proveedor,
			to_char((l.fecha_caducidad AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS caducidad
		FROM lotes l JOIN producto_negocio pn ON pn.id = l.producto_negocio_id AND pn.negocio_id = @negocio`+unirOferta+`
		JOIN inventario_sucursal i ON i.producto_negocio_id = pn.id AND i.sucursal_id = l.sucursal_id AND i.stock_actual > 0
		LEFT JOIN proveedores pr ON pr.id = l.proveedor_id
		WHERE l.sucursal_id = @sucursal AND l.activo AND l.fecha_caducidad IS NOT NULL
			AND (l.fecha_caducidad AT TIME ZONE 'UTC')::date BETWEEN CAST(@cad_desde AS date) AND CAST(@cad_hasta AS date)
		ORDER BY l.fecha_caducidad, producto`, limites).Scan(&filas).Error; err != nil {
		return err
	}
	t.Lotes = []tableroapp.Lote{}
	hoyUTC := time.Date(hoy.Year(), hoy.Month(), hoy.Day(), 0, 0, 0, 0, time.UTC)
	for _, f := range filas {
		fecha, err := time.Parse(formatoDia, f.Caducidad)
		if err != nil {
			return err
		}
		t.Lotes = append(t.Lotes, tableroapp.Lote{ID: f.ID, Producto: f.Producto, NumeroLote: f.NumeroLote, VentaPor: f.VentaPor, Recibido: f.Recibido,
			Proveedor: f.Proveedor, Caducidad: f.Caducidad, Dias: int(fecha.Sub(hoyUTC).Hours() / 24)})
	}
	return nil
}

// Compras lee lo vendido en los últimos días completos y desde cuándo la sucursal registra ventas,
// para no dividir entre días en que aún no se vendía nada.
func (r *Repository) Compras(negocioID, sucursalID uuid.UUID, ahora time.Time) ([]tableroapp.FilaCompra, error) {
	hoy := tableroapp.Medianoche(ahora)
	inicio := hoy.AddDate(0, 0, -tableroapp.DiasHistorial)
	filtro := map[string]any{"negocio": negocioID, "sucursal": sucursalID, "zona": ahora.Location().String(),
		"inicio": inicio, "hoy": hoy, "inicio_fecha": inicio.Format(formatoDia), "hoy_fecha": hoy.Format(formatoDia)}
	var filas []struct {
		ProductoNegocioID uuid.UUID
		Nombre, VentaPor  string
		Existencia        domain.Cantidad
		Vendido           domain.Cantidad
		Dias              int
		ProveedorID       *uuid.UUID
		Proveedor         *string
		Costo             *int64
	}
	err := leer(r.db, func(tx *gorm.DB) error {
		return tx.Raw(`WITH vendido AS (
				SELECT l.producto_negocio_id, SUM(`+cantidadLinea+`)::bigint AS vendido
				FROM ventas v JOIN venta_lineas l ON l.venta_id = v.id
				WHERE `+ventasPagadas+` AND v.creado_en >= @inicio AND v.creado_en < @hoy
				GROUP BY 1),
			arranque AS (SELECT MIN(v.creado_en) AS primera FROM ventas v WHERE `+ventasPagadas+`)
			SELECT pn.id AS producto_negocio_id, `+nombreOferta+` AS nombre, `+ventaPor+` AS venta_por,
				GREATEST(round(COALESCE(i.stock_actual, 0) * 1000), 0)::bigint AS existencia, vd.vendido,
				(CAST(@hoy_fecha AS date) - GREATEST(CAST(@inicio_fecha AS date),
					(GREATEST(COALESCE(i.creado_en, a.primera), a.primera) AT TIME ZONE @zona)::date)) AS dias,
				COALESCE(ult.proveedor_id, pp.proveedor_id) AS proveedor_id, COALESCE(ult.nombre, pp.nombre) AS proveedor,
				CASE WHEN ps.costo_vigente > 0 THEN round(ps.costo_vigente * 100)::bigint END AS costo
			FROM vendido vd CROSS JOIN arranque a
			JOIN producto_negocio pn ON pn.id = vd.producto_negocio_id AND pn.negocio_id = @negocio AND pn.activo`+unirOferta+`
			LEFT JOIN inventario_sucursal i ON i.producto_negocio_id = pn.id AND i.sucursal_id = @sucursal
			LEFT JOIN precios_sucursal ps ON ps.producto_negocio_id = pn.id AND ps.sucursal_id = @sucursal
			LEFT JOIN LATERAL (SELECT c.proveedor_id, pr.nombre FROM compras_proveedor_detalles d
				JOIN compras_proveedor c ON c.id = d.compra_id JOIN proveedores pr ON pr.id = c.proveedor_id
				WHERE d.producto_negocio_id = pn.id AND c.sucursal_id = @sucursal AND c.negocio_id = @negocio AND c.estado = 'ACTIVA' AND NOT d.cancelado
				ORDER BY c.fecha_recepcion DESC, c.creado_en DESC LIMIT 1) ult ON TRUE
			LEFT JOIN LATERAL (SELECT x.proveedor_id, pr.nombre FROM producto_proveedor x JOIN proveedores pr ON pr.id = x.proveedor_id AND pr.negocio_id = @negocio
				WHERE x.producto_negocio_id = pn.id ORDER BY x.es_principal DESC, x.creado_en LIMIT 1) pp ON TRUE
			WHERE COALESCE(p.activo, vp.activo AND pv.activo) = TRUE`, filtro).Scan(&filas).Error
	})
	resultado := make([]tableroapp.FilaCompra, 0, len(filas))
	for _, f := range filas {
		resultado = append(resultado, tableroapp.FilaCompra{ProductoNegocioID: f.ProductoNegocioID, Nombre: f.Nombre, VentaPor: f.VentaPor,
			Existencia: f.Existencia, Vendido: f.Vendido, DiasHistorial: min(f.Dias, tableroapp.DiasHistorial), ProveedorID: f.ProveedorID,
			Proveedor: f.Proveedor, Costo: centavos(f.Costo)})
	}
	return resultado, err
}

// Vendedor lee solo las ventas de la persona: hoy y los días anteriores en que vendió, para su promedio.
func (r *Repository) Vendedor(negocioID, sucursalID, usuarioID uuid.UUID, ahora time.Time) (tableroapp.Cifras, tableroapp.HorasVendedor, error) {
	hoy := tableroapp.Medianoche(ahora)
	filtro := map[string]any{"negocio": negocioID, "sucursal": sucursalID, "usuario": usuarioID, "zona": ahora.Location().String(),
		"desde_cubetas": hoy.AddDate(0, 0, -tableroapp.DiasHistorial), "hasta": ahora}
	var cifras tableroapp.Cifras
	var horas tableroapp.HorasVendedor
	err := leer(r.db, func(tx *gorm.DB) error {
		porHora, err := cubetas(tx, filtro, ` AND v.usuario_id = @usuario`)
		if err != nil {
			return err
		}
		diasAntes := map[string]bool{}
		for clave, c := range porHora {
			instante, err := time.ParseInLocation(formatoHora, clave, ahora.Location())
			if err != nil {
				return err
			}
			if instante.Before(hoy) {
				horas.Antes[instante.Hour()] += domain.Centavos(c.Vendido)
				diasAntes[instante.Format(formatoDia)] = true
				continue
			}
			horas.Hoy[instante.Hour()] += domain.Centavos(c.Vendido)
			cifras.Vendido += domain.Centavos(c.Vendido)
			cifras.Tickets += c.Tickets
		}
		horas.DiasAntes = len(diasAntes)
		var caja []struct {
			Nombre    string
			AbiertaEn time.Time
		}
		if err := tx.Raw(`SELECT c.nombre, s.abierta_en FROM caja_sesiones s JOIN cajas c ON c.id = s.caja_id
			WHERE s.negocio_id = @negocio AND s.sucursal_id = @sucursal AND s.estado = 'ABIERTA'
				AND (s.abierta_por_usuario_id = @usuario OR EXISTS (SELECT 1 FROM caja_usuarios cu WHERE cu.caja_id = c.id AND cu.usuario_id = @usuario))
			ORDER BY (s.abierta_por_usuario_id = @usuario) DESC, s.abierta_en DESC LIMIT 1`, filtro).Scan(&caja).Error; err != nil {
			return err
		}
		if len(caja) > 0 {
			horas.Caja, horas.CajaDesde = &caja[0].Nombre, &caja[0].AbiertaEn
		}
		return nil
	})
	return cifras, horas, err
}
