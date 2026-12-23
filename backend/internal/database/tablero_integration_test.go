package database

import (
	"os"
	"strings"
	"testing"
	"time"

	tableroapp "tienda/backend/internal/application/tablero"
	"tienda/backend/internal/domain"
	cajadomain "tienda/backend/internal/domain/caja"
	cuentadomain "tienda/backend/internal/domain/cuenta"
	negociodomain "tienda/backend/internal/domain/negocio"
	preciodomain "tienda/backend/internal/domain/precio"
	ventadomain "tienda/backend/internal/domain/venta"
	tableroinfra "tienda/backend/internal/infrastructure/tablero"

	"github.com/google/uuid"
)

// TestTablero cubre el inicio: cifras cortadas a la misma hora, zona horaria, sucursal y negocio aislados,
// utilidad sin líneas sin costo, «Qué comprar» para 10 días, lotes, mermas, cajas y el día de quien vende.
func TestTablero(t *testing.T) {
	url := os.Getenv("VENTAS_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("VENTAS_TEST_DATABASE_URL no está configurada")
	}
	if !strings.Contains(url, "tienda_ventas_test") {
		t.Fatal("la prueba destructiva sólo puede usar una base llamada tienda_ventas_test")
	}
	db, err := Open(url)
	if err != nil {
		t.Fatal(err)
	}
	ok := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	ok(db.Exec(`DROP SCHEMA public CASCADE`).Error)
	ok(db.Exec(`CREATE SCHEMA public`).Error)
	ok(Init(db))

	lugar := zona(t)
	ahora := time.Date(2026, 12, 16, 14, 30, 0, 0, lugar)
	hoy := time.Date(2026, 12, 16, 0, 0, 0, 0, lugar)
	a := func(dias, hora, minuto int) time.Time {
		return hoy.AddDate(0, 0, dias).Add(time.Duration(hora)*time.Hour + time.Duration(minuto)*time.Minute)
	}

	crearNegocio := func(slug string) (uuid.UUID, uuid.UUID, uuid.UUID) {
		n := negociodomain.Negocio{ID: uuid.New(), Slug: slug, NombreComercial: slug, Nombre: slug, CodigoMoneda: "MXN", ZonaHoraria: "America/Mexico_City", Estado: "activo"}
		ok(db.Create(&n).Error)
		ids := []uuid.UUID{}
		for _, codigo := range []string{"SUC-001", "SUC-002"} {
			s := negociodomain.Sucursal{ID: uuid.New(), NegocioID: n.ID, Codigo: codigo, Nombre: codigo, EsPrincipal: codigo == "SUC-001", Activo: true}
			ok(db.Create(&s).Error)
			ids = append(ids, s.ID)
		}
		return n.ID, ids[0], ids[1]
	}
	negocio, sucursal, otraSucursal := crearNegocio("tablero")
	ajeno, ajenaSucursal, _ := crearNegocio("tablero-ajeno")

	persona := func(correo, nombre string) uuid.UUID {
		u := cuentadomain.Usuario{ID: uuid.New(), Correo: correo, HashContrasena: "no-usada-en-prueba", Estado: "activo"}
		ok(db.Create(&u).Error)
		if nombre != "" {
			ok(db.Exec(`INSERT INTO perfil_usuarios (id, usuario_id, nombres, primer_apellido, creado_en, actualizado_en) VALUES (gen_random_uuid(), ?, ?, 'Prueba', now(), now())`, u.ID, nombre).Error)
		}
		return u.ID
	}
	ana, beto := persona("ana@example.com", "Ana"), persona("beto@example.com", "Beto")

	nombres := map[uuid.UUID]string{}
	producto := func(negocioID, sucursalID uuid.UUID, nombre, ventaPor string, precio, costo, stock float64, alta time.Time) uuid.UUID {
		p := domain.Producto{NegocioID: negocioID, Nombre: nombre, VentaPor: ventaPor, Activo: true}
		ok(db.Create(&p).Error)
		oferta := domain.ProductoNegocio{NegocioID: negocioID, ProductoID: &p.ID, PrecioIncluyeImpuestos: true, Activo: true}
		ok(db.Create(&oferta).Error)
		ok(db.Create(&preciodomain.PrecioSucursal{NegocioID: negocioID, SucursalID: sucursalID, ProductoNegocioID: oferta.ID, PrecioVenta: precio, CostoVigente: costo}).Error)
		ok(db.Create(&domain.InventarioSucursal{SucursalID: sucursalID, ProductoNegocioID: oferta.ID, StockActual: stock, CreadoEn: alta}).Error)
		nombres[oferta.ID] = nombre
		return oferta.ID
	}
	leche := producto(negocio, sucursal, "Leche", domain.VentaPorPieza, 28, 15, 0, a(-40, 8, 0))
	jamon := producto(negocio, sucursal, "Jamón", domain.VentaPorKilo, 168, 100, 1.25, a(-40, 8, 0))
	pan := producto(negocio, sucursal, "Pan", domain.VentaPorPieza, 10, 0, 0, a(-60, 8, 0))
	cafe := producto(negocio, sucursal, "Café", domain.VentaPorPieza, 50, 30, 4, a(-3, 8, 0))
	veladora := producto(negocio, sucursal, "Veladora", domain.VentaPorPieza, 30, 20, 10, a(-60, 8, 0))
	cocaAjena := producto(ajeno, ajenaSucursal, "Coca ajena", domain.VentaPorPieza, 99, 1, 9, a(-60, 8, 0))

	proveedor := domain.Proveedor{NegocioID: negocio, Nombre: "Lácteos El Roble", Activo: true}
	ok(db.Create(&proveedor).Error)
	ok(db.Create(&domain.ProductoProveedor{ProductoNegocioID: leche, ProveedorID: proveedor.ID, EsPrincipal: true}).Error)

	type renglon struct {
		producto uuid.UUID
		ventaPor string
		cantidad domain.Cantidad
		precio   int64
		costo    *int64
	}
	cent := func(v int64) *int64 { return &v }
	numero := map[uuid.UUID]int64{}
	vender := func(negocioID, sucursalID, usuario uuid.UUID, cuando time.Time, estado string, lineas ...renglon) {
		t.Helper()
		numero[negocioID]++
		v := ventadomain.Venta{ID: uuid.New(), NegocioID: negocioID, SucursalID: sucursalID, Numero: numero[negocioID], Folio: "V-" + uuid.NewString()[:8],
			UsuarioID: usuario, FormaPago: ventadomain.PagoEfectivo, Estado: estado, CreadoEn: cuando.UTC()}
		for i, l := range lineas {
			importe := domain.Centavos(int64(l.cantidad) * l.precio / 1000)
			linea := ventadomain.VentaLinea{ID: uuid.New(), VentaID: v.ID, ProductoNegocioID: l.producto, Nombre: nombres[l.producto], VentaPor: l.ventaPor,
				Cantidad: l.cantidad.Piezas(), PrecioUnitario: domain.Centavos(l.precio), Importe: importe, Orden: i}
			if l.ventaPor != domain.VentaPorPieza {
				medida := l.cantidad
				linea.Cantidad, linea.CantidadMilesimas = 1, &medida
			}
			if l.costo != nil {
				costo := domain.Centavos(*l.costo)
				linea.CostoUnitario = &costo
			}
			v.Lineas = append(v.Lineas, linea)
			v.Total += importe
			v.Piezas++
		}
		v.Subtotal, v.Recibido = v.Total, v.Total
		ok(db.Create(&v).Error)
	}
	pz := domain.CantidadPiezas
	// Arranque de ventas hace 40 días.
	vender(negocio, sucursal, beto, a(-40, 9, 0), ventadomain.EstadoPagada, renglon{pan, domain.VentaPorPieza, pz(1), 1000, nil})
	// Leche: 7 piezas cada día de los 28 anteriores, a las 7:00, vendidas por Ana.
	for d := -28; d <= -1; d++ {
		vender(negocio, sucursal, ana, a(d, 7, 0), ventadomain.EstadoPagada, renglon{leche, domain.VentaPorPieza, pz(7), 2800, cent(1500)})
	}
	// Jamón: 22.400 kg hace 5 días.
	vender(negocio, sucursal, beto, a(-5, 12, 0), ventadomain.EstadoPagada, renglon{jamon, domain.VentaPorKilo, 22400, 16800, cent(10000)})
	// Ayer: antes del corte (10:00) y después (15:00 y 23:30), todo pan de Beto; café llegó hace 3 días.
	vender(negocio, sucursal, beto, a(-1, 10, 0), ventadomain.EstadoPagada, renglon{pan, domain.VentaPorPieza, pz(4), 1000, nil})
	vender(negocio, sucursal, beto, a(-1, 15, 0), ventadomain.EstadoPagada, renglon{pan, domain.VentaPorPieza, pz(50), 1000, nil})
	vender(negocio, sucursal, beto, a(-1, 23, 30), ventadomain.EstadoPagada, renglon{pan, domain.VentaPorPieza, pz(3), 1000, nil}, renglon{cafe, domain.VentaPorPieza, pz(5), 5000, cent(3000)})
	// Hoy: 00:30 pan sin costo (Ana), 9:00 leche (Ana), 13:00 medio kilo de jamón (Beto).
	vender(negocio, sucursal, ana, a(0, 0, 30), ventadomain.EstadoPagada, renglon{pan, domain.VentaPorPieza, pz(1), 1000, nil})
	vender(negocio, sucursal, ana, a(0, 9, 0), ventadomain.EstadoPagada, renglon{leche, domain.VentaPorPieza, pz(2), 2800, cent(1500)})
	vender(negocio, sucursal, beto, a(0, 13, 0), ventadomain.EstadoPagada, renglon{jamon, domain.VentaPorKilo, 500, 16800, cent(10000)})
	// No cuentan: cancelada, otra sucursal y otro negocio.
	vender(negocio, sucursal, ana, a(0, 11, 0), ventadomain.EstadoCancelada, renglon{leche, domain.VentaPorPieza, pz(100), 2800, cent(1500)})
	vender(negocio, otraSucursal, ana, a(0, 11, 0), ventadomain.EstadoPagada, renglon{leche, domain.VentaPorPieza, pz(100), 2800, cent(1500)})
	vender(ajeno, ajenaSucursal, ana, a(0, 11, 0), ventadomain.EstadoPagada, renglon{cocaAjena, domain.VentaPorPieza, pz(100), 9900, cent(100)})

	// Lotes: jamón caduca en 3 días, veladora caducó hace 2, otro de jamón en 45 días (fuera de la ventana).
	caducidad := func(dias int) *time.Time {
		d := hoy.AddDate(0, 0, dias)
		f := time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)
		return &f
	}
	numeroLote := "L-1"
	for _, l := range []domain.Lote{
		{SucursalID: sucursal, ProductoNegocioID: jamon, ProveedorID: &proveedor.ID, NumeroLote: &numeroLote, CantidadInicial: 5, CantidadActual: 5, FechaCaducidad: caducidad(3), FechaRecepcion: a(-10, 0, 0), Activo: true},
		{SucursalID: sucursal, ProductoNegocioID: veladora, CantidadInicial: 12, CantidadActual: 12, FechaCaducidad: caducidad(-2), FechaRecepcion: a(-50, 0, 0), Activo: true},
		{SucursalID: sucursal, ProductoNegocioID: jamon, CantidadInicial: 3, CantidadActual: 3, FechaCaducidad: caducidad(45), FechaRecepcion: a(-2, 0, 0), Activo: true},
	} {
		l.ID = uuid.New()
		ok(db.Create(&l).Error)
	}
	// Merma de 0.400 kg de jamón hoy.
	costoMerma, referencia := 100.0, domain.VentaPorKilo
	ok(db.Create(&domain.MovimientoInventario{ID: uuid.New(), SucursalID: sucursal, ProductoNegocioID: jamon, Tipo: "MERMA", Cantidad: -0.4, StockAnterior: 1.65, StockNuevo: 1.25,
		CostoUnitario: &costoMerma, Referencia: &referencia, CreadoEn: a(0, 11, 0)}).Error)
	// Caja: abierta por Ana con $500 de fondo; ayer faltaron $85 en el corte de Beto.
	caja := cajadomain.Caja{ID: uuid.New(), NegocioID: negocio, SucursalID: sucursal, Nombre: "Caja 1", Activa: true}
	ok(db.Create(&caja).Error)
	ok(db.Create(&cajadomain.Sesion{ID: uuid.New(), NegocioID: negocio, CajaID: caja.ID, SucursalID: sucursal, Estado: cajadomain.EstadoAbierta, Fondo: 50000, Esperado: 50000,
		AbiertaPorUsuarioID: ana, AbiertaEn: a(0, 8, 2)}).Error)
	diferencia, contado, cerrada := domain.Centavos(-8500), domain.Centavos(91500), a(-1, 21, 4)
	ok(db.Create(&cajadomain.Sesion{ID: uuid.New(), NegocioID: negocio, CajaID: caja.ID, SucursalID: sucursal, Estado: cajadomain.EstadoCerrada, Fondo: 50000, Esperado: 100000,
		Contado: &contado, Diferencia: &diferencia, AbiertaPorUsuarioID: beto, CerradaPorUsuarioID: &beto, AbiertaEn: a(-1, 8, 0), CerradaEn: &cerrada}).Error)

	servicio := tableroapp.NewService(tableroinfra.NewRepository(db)).ConReloj(func() time.Time { return ahora })
	todo := tableroapp.Alcance{VerCostos: true, Compras: true, Caja: true, Mermas: true, Precios: true}

	t.Run("hoy contra ayer a la misma hora, sin canceladas ni otras sucursales", func(t *testing.T) {
		r, err := servicio.Administrador(negocio, sucursal, "hoy", todo)
		ok(err)
		if r.Actual.Vendido != 15000 || r.Actual.Tickets != 3 || r.Actual.Promedio != 5000 {
			t.Fatalf("hoy: %+v", r.Actual)
		}
		// La línea de pan no tiene costo: la utilidad solo suma leche (5600 − 3000) y jamón (8400 − 5000).
		if r.Actual.Utilidad == nil || *r.Actual.Utilidad != 6000 {
			t.Fatalf("utilidad de hoy: %v", r.Actual.Utilidad)
		}
		// Ayer hasta las 14:30: leche de las 7:00 y pan de las 10:00; las de 15:00 y 23:30 quedan fuera.
		if r.Anterior.Vendido != 23600 || r.Anterior.Tickets != 2 {
			t.Fatalf("ayer a esta hora: %+v", r.Anterior)
		}
		if len(r.Tendencia) != 15 || r.Tendencia[0].Vendido != 1000 || r.Tendencia[0].Utilidad != nil || r.Tendencia[9].Vendido != 5600 || r.Tendencia[13].Vendido != 8400 {
			t.Fatalf("tendencia por hora: %+v", r.Tendencia)
		}
		if len(r.Semana) != 7 || r.Semana[6].Ventas != 15000 || r.Semana[5].Ventas != 19600+4000+50000+3000+25000 {
			t.Fatalf("semana: %+v", r.Semana)
		}
		if r.Semana[6].Compras == nil || *r.Semana[6].Compras != 0 {
			t.Fatalf("compras de hoy: %+v", r.Semana[6])
		}
		if len(r.Personas) != 2 || r.Personas[0].UsuarioID != beto || r.Personas[0].Vendido != 8400 || r.Personas[1].Tickets != 2 || r.Personas[1].Vendido != 6600 {
			t.Fatalf("personas: %+v", r.Personas)
		}
		if len(r.Vendidos) != 3 || r.Vendidos[0].ProductoNegocioID != jamon || r.Vendidos[0].Cantidad != 500 {
			t.Fatalf("vendidos: %+v", r.Vendidos)
		}
		if len(r.Ganancia) != 2 || r.Ganancia[0].ProductoNegocioID != jamon || r.Ganancia[0].Importe != 3400 {
			t.Fatalf("ganancia: %+v", r.Ganancia)
		}
	})

	t.Run("horas, sin movimiento, mermas, cajas y lotes", func(t *testing.T) {
		r, err := servicio.Administrador(negocio, sucursal, "7", todo)
		ok(err)
		encontrada := false
		for _, h := range r.Horas {
			if h.Dia == int(a(-1, 0, 0).Weekday()) && h.Hora == 7 {
				encontrada = h.Promedio == 19600
			}
		}
		if !encontrada {
			t.Fatalf("la leche de las 7:00 promedia $196 cada día: %+v", r.Horas)
		}
		if len(r.SinMovimiento) != 1 || r.SinMovimiento[0].ProductoNegocioID != veladora || r.SinMovimiento[0].Valor == nil || *r.SinMovimiento[0].Valor != 20000 {
			t.Fatalf("sin movimiento: %+v", r.SinMovimiento)
		}
		if r.Mermas == nil || r.Mermas.Registros != 1 || r.Mermas.Perdido == nil || *r.Mermas.Perdido != 4000 || r.Mermas.Mayor == nil || r.Mermas.Mayor.Cantidad != 400 {
			t.Fatalf("mermas: %+v", r.Mermas)
		}
		if len(r.Cajas) != 1 || r.Cajas[0].Esperado != 50000 || !strings.HasPrefix(r.Cajas[0].Persona, "Ana") {
			t.Fatalf("cajas abiertas: %+v", r.Cajas)
		}
		if r.Faltante == nil || r.Faltante.Diferencia != -8500 || !strings.HasPrefix(r.Faltante.Persona, "Beto") {
			t.Fatalf("faltante: %+v", r.Faltante)
		}
		if r.PorValidar == nil || *r.PorValidar != 0 {
			t.Fatalf("costos por validar: %v", r.PorValidar)
		}
		if !r.ConCaducidades || len(r.Lotes) != 2 || r.Lotes[0].Producto != "Veladora" || r.Lotes[0].Dias != -2 || r.Lotes[1].Dias != 3 ||
			r.Lotes[1].Recibido != 5000 || r.Lotes[1].Proveedor == nil || *r.Lotes[1].Proveedor != "Lácteos El Roble" {
			t.Fatalf("lotes: %+v", r.Lotes)
		}
		sinPermisos, err := servicio.Administrador(negocio, sucursal, "7", tableroapp.Alcance{})
		ok(err)
		if sinPermisos.Actual.Utilidad != nil || sinPermisos.Ganancia != nil || sinPermisos.Lotes != nil || sinPermisos.Cajas != nil || sinPermisos.Mermas != nil ||
			sinPermisos.SinMovimiento[0].Valor != nil || sinPermisos.Semana[0].Compras != nil {
			t.Fatalf("sin permisos no salen costos, compras, cajas ni mermas: %+v", sinPermisos)
		}
		if _, err := servicio.Administrador(negocio, sucursal, "semana", todo); err != tableroapp.ErrPeriodoInvalido {
			t.Fatalf("periodo inválido: %v", err)
		}
	})

	t.Run("qué comprar para 10 días", func(t *testing.T) {
		r, err := servicio.Compras(negocio, sucursal, true)
		ok(err)
		if r.Dias != 10 || len(r.Items) != 3 {
			t.Fatalf("sugerencias: %+v", r)
		}
		// Leche: 7 al día y agotada → 70; pan: 57 en 28 días → 2.04 al día → 21; jamón: 0.800 kg al día con 1.250 → 6.750 kg.
		esperado := []struct {
			id      uuid.UUID
			comprar domain.Cantidad
		}{{leche, 70000}, {pan, 21000}, {jamon, 6750}}
		for i, e := range esperado {
			if r.Items[i].ProductoNegocioID != e.id || r.Items[i].Comprar != e.comprar {
				t.Fatalf("renglón %d: %+v", i, r.Items[i])
			}
		}
		if r.Items[0].Proveedor == nil || *r.Items[0].Proveedor != "Lácteos El Roble" || r.Items[0].Costo == nil || *r.Items[0].Costo != 1500 {
			t.Fatalf("proveedor y costo de la leche: %+v", r.Items[0])
		}
		if r.Items[1].Costo != nil {
			t.Fatalf("pan sin costo: %+v", r.Items[1])
		}
		if len(r.SinHistorial) != 1 || r.SinHistorial[0].ProductoNegocioID != cafe || r.SinHistorial[0].Dias != 3 {
			t.Fatalf("sin historial: %+v", r.SinHistorial)
		}
		sinCostos, err := servicio.Compras(negocio, sucursal, false)
		ok(err)
		if sinCostos.Items[0].Costo != nil {
			t.Fatal("sin ventas.ver_costos no sale el costo")
		}
	})

	t.Run("el día de quien vende solo cuenta sus ventas", func(t *testing.T) {
		v, err := servicio.Vendedor(negocio, sucursal, ana)
		ok(err)
		if v.Actual.Vendido != 6600 || v.Actual.Tickets != 2 || v.Actual.Promedio != 3300 || v.Actual.Utilidad != nil {
			t.Fatalf("cifras de Ana: %+v", v.Actual)
		}
		if v.Hora != 14 || len(v.Hoy) != 15 || v.Hoy[0] != 1000 || v.Hoy[9] != 6600 || v.Hoy[14] != 6600 {
			t.Fatalf("acumulado de hoy: %v", v.Hoy)
		}
		if v.DiasPromedio != 28 || len(v.Promedio) != 24 || v.Promedio[6] != 0 || v.Promedio[7] != 19600 || v.Promedio[23] != 19600 {
			t.Fatalf("promedio: %d %v", v.DiasPromedio, v.Promedio)
		}
		if v.Caja == nil || *v.Caja != "Caja 1" {
			t.Fatalf("caja de Ana: %v", v.Caja)
		}
		b, err := servicio.Vendedor(negocio, sucursal, beto)
		ok(err)
		if b.Actual.Vendido != 8400 || b.Caja != nil {
			t.Fatalf("Beto: %+v", b)
		}
	})
}
