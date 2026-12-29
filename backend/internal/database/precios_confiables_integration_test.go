package database

import (
	"errors"
	"strings"
	"testing"
	"time"

	bitacoraapp "tienda/backend/internal/application/bitacora"
	compraapp "tienda/backend/internal/application/compra"
	precioapp "tienda/backend/internal/application/precio"
	"tienda/backend/internal/domain"
	bitacoradomain "tienda/backend/internal/domain/bitacora"
	compradomain "tienda/backend/internal/domain/compra"
	preciodomain "tienda/backend/internal/domain/precio"
	bitacorainfra "tienda/backend/internal/infrastructure/bitacora"
	precioinfra "tienda/backend/internal/infrastructure/precio"

	"github.com/google/uuid"
)

func (f *comprasFixture) fijarPrecio(t *testing.T, nombre string, costo, precio float64) {
	t.Helper()
	if err := f.db.Exec(`UPDATE precios_sucursal SET costo_vigente = ?, precio_venta = ?, margen = ? WHERE sucursal_id = ? AND producto_negocio_id = ?`,
		costo, precio, preciodomain.Margen(costo, precio), f.sucursal.ID, f.productos[nombre]).Error; err != nil {
		t.Fatal(err)
	}
}

func (f *comprasFixture) vigente(t *testing.T, nombre string) preciodomain.PrecioSucursal {
	t.Helper()
	var p preciodomain.PrecioSucursal
	if err := f.db.Where("sucursal_id = ? AND producto_negocio_id = ?", f.sucursal.ID, f.productos[nombre]).First(&p).Error; err != nil {
		t.Fatal(err)
	}
	return p
}

func (f *comprasFixture) pendiente(t *testing.T, detalleID uuid.UUID) precioapp.PropuestaResumen {
	t.Helper()
	for _, item := range f.pendientes(t, precioapp.FiltroPendientes{}) {
		if item.CompraDetalleID == detalleID {
			return item
		}
	}
	t.Fatalf("el renglón %s no está pendiente", detalleID)
	return precioapp.PropuestaResumen{}
}

// recibir compra una caja de 12 al costo por pieza dado, sin impuestos, en la fecha de recepción indicada.
func (f *comprasFixture) recibir(t *testing.T, fecha, nombre string, costos ...float64) compradomain.CompraProveedor {
	t.Helper()
	var renglones []compraapp.CrearDetalleInput
	for _, costo := range costos {
		renglones = append(renglones, f.renglon(nombre, costo*12, tasa(0), tasa(0)))
	}
	input := f.entrada(renglones...)
	input.FechaRecepcion = fecha
	return f.comprar(t, input)
}

func (f *comprasFixture) validar(t *testing.T, detalleID uuid.UUID, precio float64) error {
	t.Helper()
	item := f.pendiente(t, detalleID)
	_, err := f.precios.Authorize(f.negocio.ID, f.usuario.ID, item.ID, precioapp.AutorizarInput{Costo: item.CostoCapturado, PrecioVenta: precio, ConfirmarCosto: true})
	return err
}

func TestPreciosConfiables(t *testing.T) {
	f := nuevoComprasFixture(t)
	n, u, s := f.negocio.ID, f.usuario.ID, f.sucursal.ID

	t.Run("V-03: sugiere según la regla y el vigente espera a la validación", func(t *testing.T) {
		f.fijarPrecio(t, "Arroz", 14.55, 18)
		compra := f.recibir(t, "2026-11-03", "Arroz", 15.41)
		if item := f.pendiente(t, compra.Detalles[0].ID); item.PrecioSugerido != 19 || item.PrecioAnterior != 18 {
			t.Fatalf("en pesos: %+v", item)
		}
		regla := preciodomain.ReglaInicial()
		regla.Conservar = preciodomain.ConservarPorcentaje
		if err := f.precios.GuardarRegla(s, regla); err != nil {
			t.Fatal(err)
		}
		if item := f.pendiente(t, compra.Detalles[0].ID); item.PrecioSugerido != 20 {
			t.Fatalf("la regla nueva aplica a lo pendiente: %+v", item)
		}
		if p := f.vigente(t, "Arroz"); p.PrecioVenta != 18 || p.CostoVigente != 14.55 {
			t.Fatalf("el vigente cambió antes de validar: %+v", p)
		}
		if err := f.precios.GuardarRegla(s, preciodomain.ReglaInicial()); err != nil {
			t.Fatal(err)
		}
		if err := f.validar(t, compra.Detalles[0].ID, 19); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Arroz"); p.PrecioVenta != 19 || p.CostoVigente != 15.41 || *p.Margen != preciodomain.Margen(15.41, 19) {
			t.Fatalf("vigente tras validar: %+v", p)
		}
	})

	t.Run("V-03: costo igual conserva el precio y costo menor ofrece otro", func(t *testing.T) {
		f.fijarPrecio(t, "Leche", 41.33, 50)
		igual := f.recibir(t, "2026-11-04", "Leche", 41.33)
		if item := f.pendiente(t, igual.Detalles[0].ID); item.PrecioSugerido != 50 || item.PrecioOpcional != nil {
			t.Fatalf("Corona Mega: %+v", item)
		}
		menor := f.recibir(t, "2026-11-05", "Leche", 39)
		if item := f.pendiente(t, menor.Detalles[0].ID); item.PrecioSugerido != 50 || item.PrecioOpcional == nil || *item.PrecioOpcional != 48 {
			t.Fatalf("costo menor: %+v", item)
		}
	})

	t.Run("V-01: gana la recepción más reciente sin importar el orden", func(t *testing.T) {
		f.fijarPrecio(t, "Gomilocas", 19, 28)
		vieja := f.recibir(t, "2026-11-10", "Gomilocas", 20)
		nueva := f.recibir(t, "2026-11-12", "Gomilocas", 22)
		if item := f.pendiente(t, vieja.Detalles[0].ID); item.Posterior != precioapp.PosteriorPendiente {
			t.Fatalf("debe avisar que hay otra más reciente: %q", item.Posterior)
		}
		if err := f.validar(t, nueva.Detalles[0].ID, 31); err != nil {
			t.Fatal(err)
		}
		if item := f.pendiente(t, vieja.Detalles[0].ID); item.Posterior != precioapp.PosteriorValidada || item.PrecioSugerido != 31 {
			t.Fatalf("vieja tras validar la nueva: %+v", item)
		}
		if err := f.validar(t, vieja.Detalles[0].ID, 25); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Gomilocas"); p.CostoVigente != 22 || p.PrecioVenta != 31 {
			t.Fatalf("la compra vieja reemplazó a la nueva: %+v", p)
		}
		if p := f.propuesta(t, vieja.Detalles[0].ID); p.Estado != preciodomain.EstadoAutorizada || *p.CostoAutorizado != 20 || *p.PrecioAutorizado != 31 {
			t.Fatalf("propuesta vieja: %+v", p)
		}
		var eventos int64
		f.db.Model(&preciodomain.HistorialCostoPrecioSucursal{}).Where("propuesta_id = ?", f.propuesta(t, vieja.Detalles[0].ID).ID).Count(&eventos)
		if eventos != 0 {
			t.Fatal("sin cambio vigente no hay historial")
		}
	})

	t.Run("V-01: recibidas el mismo día, gana la última capturada aunque cueste menos", func(t *testing.T) {
		inicio := time.Now().Add(-time.Minute)
		primera := f.recibir(t, "2026-11-12", "Leche", 24)
		ultima := f.recibir(t, "2026-11-12", "Leche", 22)
		capturada := f.compraGuardada(t, ultima.ID).CreadoEn
		if capturada.Before(inicio) || !capturada.After(f.compraGuardada(t, primera.ID).CreadoEn) {
			t.Fatalf("fecha de captura: %v", capturada)
		}
		if err := f.validar(t, ultima.Detalles[0].ID, 30); err != nil {
			t.Fatal(err)
		}
		if err := f.validar(t, primera.Detalles[0].ID, 33); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Leche"); p.CostoVigente != 22 || p.PrecioVenta != 30 {
			t.Fatalf("vigente: %+v", p)
		}
	})

	t.Run("editar una compra anterior sin fecha de captura no se la inventa", func(t *testing.T) {
		compra := f.recibir(t, "2026-11-11", "Arroz", 10)
		if err := f.db.Model(&compradomain.CompraProveedor{}).Where("id = ?", compra.ID).Update("creado_en", time.Time{}).Error; err != nil {
			t.Fatal(err)
		}
		input := edicion(f.compraGuardada(t, compra.ID))
		input.FolioDocumento = "SIN-CAPTURA-1"
		if _, err := f.compras.Edit(n, u, compra.ID, input); err != nil {
			t.Fatal(err)
		}
		if g := f.compraGuardada(t, compra.ID); g.FolioDocumento != "SIN-CAPTURA-1" || g.CreadoEn.Year() > 1 {
			t.Fatalf("compra anterior: %q %v", g.FolioDocumento, g.CreadoEn)
		}
	})

	t.Run("V-01: una compra suspendida no cuenta como más reciente", func(t *testing.T) {
		vieja := f.recibir(t, "2026-11-13", "Gomilocas", 23)
		nueva := f.recibir(t, "2026-11-14", "Gomilocas", 30)
		if err := f.validar(t, nueva.Detalles[0].ID, 40); err != nil {
			t.Fatal(err)
		}
		if _, err := f.compras.Suspend(n, u, nueva.ID, "Mercancía devuelta"); err != nil {
			t.Fatal(err)
		}
		if err := f.validar(t, vieja.Detalles[0].ID, 32); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Gomilocas"); p.CostoVigente != 23 || p.PrecioVenta != 32 {
			t.Fatalf("vigente: %+v", p)
		}
	})

	t.Run("V-01: dos veces en el ticket, queda el costo más alto", func(t *testing.T) {
		compra := f.recibir(t, "2026-11-15", "Gomilocas", 26, 24)
		alto, bajo := f.pendiente(t, compra.Detalles[0].ID), f.pendiente(t, compra.Detalles[1].ID)
		if alto.Posterior != "" || bajo.Posterior != precioapp.PosteriorMismoTicket {
			t.Fatalf("avisos: %q y %q", alto.Posterior, bajo.Posterior)
		}
		if _, err := f.precios.AuthorizePurchase(n, u, compra.ID, precioapp.AutorizarCompraInput{Renglones: []precioapp.AutorizarRenglonInput{
			{PropuestaID: alto.ID, AutorizarInput: precioapp.AutorizarInput{PrecioVenta: 36}}, {PropuestaID: bajo.ID, AutorizarInput: precioapp.AutorizarInput{PrecioVenta: 34}}}}); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Gomilocas"); p.CostoVigente != 26 || p.PrecioVenta != 36 {
			t.Fatalf("vigente: %+v", p)
		}
	})

	t.Run("V-01: la selección se valida en orden de recepción y todo o nada", func(t *testing.T) {
		vieja := f.pendiente(t, f.recibir(t, "2026-11-16", "Gomilocas", 27).Detalles[0].ID)
		nueva := f.pendiente(t, f.recibir(t, "2026-11-17", "Gomilocas", 28).Detalles[0].ID)
		fila := func(p precioapp.PropuestaResumen, precio float64) precioapp.AutorizarRenglonInput {
			return precioapp.AutorizarRenglonInput{PropuestaID: p.ID, AutorizarInput: precioapp.AutorizarInput{Costo: p.CostoCapturado, PrecioVenta: precio}}
		}
		if _, err := f.precios.AuthorizeSelection(n, u, precioapp.AutorizarCompraInput{Renglones: []precioapp.AutorizarRenglonInput{fila(nueva, 38), fila(vieja, 20)}}); err == nil || !strings.Contains(err.Error(), "menor al costo") {
			t.Fatalf("precio bajo el costo: %v", err)
		}
		if p := f.vigente(t, "Gomilocas"); p.CostoVigente != 26 {
			t.Fatalf("el rechazo dejó cambios: %+v", p)
		}
		items, err := f.precios.AuthorizeSelection(n, u, precioapp.AutorizarCompraInput{Renglones: []precioapp.AutorizarRenglonInput{fila(nueva, 38), fila(vieja, 37)}})
		if err != nil || len(items) != 2 || items[0].ID != vieja.ID {
			t.Fatalf("selección: %v %+v", err, items)
		}
		if p := f.vigente(t, "Gomilocas"); p.CostoVigente != 28 || p.PrecioVenta != 38 {
			t.Fatalf("vigente: %+v", p)
		}
	})

	t.Run("V-02 y V-05: el historial guarda lo vigente al validar y el ajuste recalcula el margen", func(t *testing.T) {
		compra := f.recibir(t, "2026-11-18", "Gomilocas", 30)
		if _, err := f.precios.AdjustPrice(n, u, f.productos["Gomilocas"], precioapp.AjustarPrecioInput{SucursalID: s, PrecioVenta: 42, Motivo: "Etiqueta"}); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Gomilocas"); *p.Margen != 0.5 {
			t.Fatalf("margen tras el ajuste: %v", *p.Margen)
		}
		if err := f.validar(t, compra.Detalles[0].ID, 45); err != nil {
			t.Fatal(err)
		}
		var evento preciodomain.HistorialCostoPrecioSucursal
		f.db.Where("propuesta_id = ?", f.propuesta(t, compra.Detalles[0].ID).ID).First(&evento)
		if evento.PrecioAnterior == nil || *evento.PrecioAnterior != 42 || *evento.CostoAnterior != 28 || *evento.PrecioNuevo != 45 || *evento.CostoNuevo != 30 {
			t.Fatalf("historial: %+v", evento)
		}
	})

	t.Run("V-04: usa el costo del servidor y avisa si cambió", func(t *testing.T) {
		compra := f.recibir(t, "2026-11-19", "Gomilocas", 31)
		abierta := f.pendiente(t, compra.Detalles[0].ID)
		input := edicion(compra)
		input.Detalles = []compraapp.EditarDetalleInput{renglonEditado(compra.Detalles[0], 1, 33*12)}
		input.TotalDocumento = tasa(33 * 12)
		if _, err := f.compras.Edit(n, u, compra.ID, input); err != nil {
			t.Fatal(err)
		}
		if _, err := f.precios.Authorize(n, u, abierta.ID, precioapp.AutorizarInput{Costo: abierta.CostoCapturado, PrecioVenta: 50}); !errors.Is(err, precioapp.ErrCostoCambiado) {
			t.Fatalf("costo viejo: %v", err)
		}
		if p := f.vigente(t, "Gomilocas"); p.CostoVigente != 30 {
			t.Fatalf("el rechazo cambió el costo: %+v", p)
		}
		if _, err := f.precios.Authorize(n, u, abierta.ID, precioapp.AutorizarInput{Margen: 9, PrecioVenta: 49.5}); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Gomilocas"); p.CostoVigente != 33 || *p.Margen != 0.5 {
			t.Fatalf("vigente: %+v", p)
		}
	})

	t.Run("la configuración acepta 0 % y queda en la bitácora", func(t *testing.T) {
		regla := preciodomain.Regla{Conservar: preciodomain.ConservarPorcentaje, Redondeo: preciodomain.RedondeoCincuenta, MargenInicial: 0, AvisoCosto: 0.055}
		servicio := precioapp.NewService(f.precios, precioinfra.Excel{})
		if _, err := servicio.GuardarRegla(s, regla); err != nil {
			t.Fatal(err)
		}
		if got, err := servicio.Regla(s); err != nil || got != regla {
			t.Fatalf("regla guardada: %+v %v", got, err)
		}
		if _, err := servicio.GuardarRegla(s, preciodomain.Regla{}); !errors.Is(err, preciodomain.ErrReglaInvalida) {
			t.Fatalf("regla vacía: %v", err)
		}
		bitacora := bitacoraapp.NewService(bitacorainfra.NewRepository(f.db))
		foto, err := bitacora.Foto(bitacoradomain.EntidadReglaPrecios, n, s)
		if err != nil || foto == nil || foto.Campos["Productos sin precio"] != "0 %" || foto.Campos["Aviso por cambio de costo"] != "5.5 %" || foto.Campos["Redondeo"] != "A 50 centavos" {
			t.Fatalf("foto: %+v %v", foto, err)
		}
		if err := bitacora.Registrar(bitacoradomain.Evento{NegocioID: n, SucursalID: &s, UsuarioID: u, Accion: bitacoradomain.ReglaPreciosEditada, EntidadID: &s, Descripcion: "Oaxaca"}, nil, foto); err != nil {
			t.Fatal(err)
		}
		listado, err := bitacora.Listar(n, bitacoraapp.Filtro{Sucursales: []uuid.UUID{s}, Grupo: bitacoradomain.GrupoPrecios, VerCostos: true, Periodo: domain.Periodo{Nombre: "hoy"}})
		if err != nil || len(listado.Items) == 0 || listado.Items[0].Accion != bitacoradomain.ReglaPreciosEditada {
			t.Fatalf("bitácora: %+v %v", listado, err)
		}
	})
}
