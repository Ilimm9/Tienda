package tablero

import (
	"testing"
	"time"

	"tienda/backend/internal/domain"

	"github.com/google/uuid"
)

func TestNuevaVentanaCortaALaMismaHora(t *testing.T) {
	zona, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		t.Fatal(err)
	}
	ahora := time.Date(2026, 12, 16, 14, 30, 0, 0, zona)
	hoy := NuevaVentana(ahora, 1)
	if !hoy.Desde.Equal(time.Date(2026, 12, 16, 0, 0, 0, 0, zona)) || !hoy.Hasta.Equal(ahora) {
		t.Fatalf("hoy: %v – %v", hoy.Desde, hoy.Hasta)
	}
	if !hoy.ADesde.Equal(time.Date(2026, 12, 15, 0, 0, 0, 0, zona)) || !hoy.AHasta.Equal(time.Date(2026, 12, 15, 14, 30, 0, 0, zona)) {
		t.Fatalf("ayer a esta hora: %v – %v", hoy.ADesde, hoy.AHasta)
	}
	semana := NuevaVentana(ahora, 7)
	if !semana.Desde.Equal(time.Date(2026, 12, 10, 0, 0, 0, 0, zona)) || !semana.ADesde.Equal(time.Date(2026, 12, 3, 0, 0, 0, 0, zona)) ||
		!semana.AHasta.Equal(time.Date(2026, 12, 9, 14, 30, 0, 0, zona)) {
		t.Fatalf("7 días: %+v", semana)
	}
}

func TestDiasDePeriodo(t *testing.T) {
	for texto, dias := range map[string]int{"": 1, "hoy": 1, "7": 7, "30": 30} {
		if got, err := DiasDePeriodo(texto); err != nil || got != dias {
			t.Fatalf("%q: %d %v", texto, got, err)
		}
	}
	if _, err := DiasDePeriodo("semana"); err != ErrPeriodoInvalido {
		t.Fatalf("esperaba periodo inválido, llegó %v", err)
	}
}

func TestSugerirParaDiezDias(t *testing.T) {
	costo := domain.Centavos(2150)
	filas := []FilaCompra{
		// 7 piezas al día, agotado: 70 piezas.
		{ProductoNegocioID: uuid.New(), Nombre: "Leche", VentaPor: domain.VentaPorPieza, Existencia: 0, Vendido: domain.CantidadPiezas(196), DiasHistorial: 28, Costo: &costo},
		// 12 piezas al día y 14 en existencia: 106 piezas.
		{ProductoNegocioID: uuid.New(), Nombre: "Refresco", VentaPor: domain.VentaPorPieza, Existencia: domain.CantidadPiezas(14), Vendido: domain.CantidadPiezas(336), DiasHistorial: 28},
		// 0.8 kg al día y 1.250 kg: 6.750 kg.
		{ProductoNegocioID: uuid.New(), Nombre: "Jamón", VentaPor: domain.VentaPorKilo, Existencia: 1250, Vendido: 22400, DiasHistorial: 28},
		// Alcanza para más de 10 días: no se recomienda.
		{ProductoNegocioID: uuid.New(), Nombre: "Sal", VentaPor: domain.VentaPorPieza, Existencia: domain.CantidadPiezas(50), Vendido: domain.CantidadPiezas(28), DiasHistorial: 28},
		// 1/3 de pieza al día con 1 pieza: 3.33 − 1 = 2.33, se redondea a 3.
		{ProductoNegocioID: uuid.New(), Nombre: "Aceite", VentaPor: domain.VentaPorPieza, Existencia: domain.CantidadPiezas(1), Vendido: domain.CantidadPiezas(3), DiasHistorial: 9},
		// Llegó hace 3 días: sin historial suficiente.
		{ProductoNegocioID: uuid.New(), Nombre: "Café", VentaPor: domain.VentaPorPieza, Vendido: domain.CantidadPiezas(5), DiasHistorial: 3},
		// Sin ventas: no aparece en ningún lado.
		{ProductoNegocioID: uuid.New(), Nombre: "Veladora", VentaPor: domain.VentaPorPieza, Existencia: domain.CantidadPiezas(3), DiasHistorial: 28},
	}
	r := Sugerir(filas)
	if r.Dias != 10 {
		t.Fatalf("días de cobertura: %d", r.Dias)
	}
	esperado := []struct {
		nombre  string
		comprar domain.Cantidad
	}{{"Leche", 70000}, {"Refresco", 106000}, {"Jamón", 6750}, {"Aceite", 3000}}
	if len(r.Items) != len(esperado) {
		t.Fatalf("sugerencias: %+v", r.Items)
	}
	for i, e := range esperado {
		if r.Items[i].Nombre != e.nombre || r.Items[i].Comprar != e.comprar {
			t.Fatalf("renglón %d: esperaba %s %d, llegó %s %d", i, e.nombre, e.comprar, r.Items[i].Nombre, r.Items[i].Comprar)
		}
	}
	if r.Items[0].DiasRestantes != 0 || r.Items[0].VentaDiaria != 7000 || r.Items[0].Costo == nil {
		t.Fatalf("leche: %+v", r.Items[0])
	}
	if len(r.SinHistorial) != 1 || r.SinHistorial[0].Nombre != "Café" || r.SinHistorial[0].Dias != 3 {
		t.Fatalf("sin historial: %+v", r.SinHistorial)
	}
}

func TestRecortarQuitaLoQueNoPuedeVer(t *testing.T) {
	utilidad, perdido, compras := domain.Centavos(500), domain.Centavos(90), domain.Centavos(1000)
	porValidar := 3
	tablero := Administrador{
		Actual:        Cifras{Vendido: 10000, Tickets: 3, Utilidad: &utilidad},
		Anterior:      Cifras{Vendido: 0, Tickets: 0, Utilidad: &utilidad},
		Tendencia:     []Punto{{Utilidad: &utilidad}},
		Semana:        []DiaSemana{{Compras: &compras}},
		Ganancia:      []ProductoCifra{{Nombre: "Leche"}},
		SinMovimiento: []ProductoQuieto{{Valor: &perdido}},
		Mermas:        &Mermas{Registros: 1, Perdido: &perdido},
		Faltante:      &Faltante{Caja: "Caja 1"},
		Cajas:         []CajaAbierta{{Caja: "Caja 1"}},
		PorValidar:    &porValidar,
		Lotes:         []Lote{{Producto: "Yogur"}}, ConCaducidades: true,
	}
	Recortar(&tablero, Alcance{Mermas: true})
	if tablero.Actual.Promedio != 3333 || tablero.Anterior.Promedio != 0 {
		t.Fatalf("promedios: %d %d", tablero.Actual.Promedio, tablero.Anterior.Promedio)
	}
	if tablero.Actual.Utilidad != nil || tablero.Anterior.Utilidad != nil || tablero.Tendencia[0].Utilidad != nil || tablero.Ganancia != nil ||
		tablero.SinMovimiento[0].Valor != nil || tablero.Mermas.Perdido != nil {
		t.Fatal("sin ventas.ver_costos no debe salir ningún costo ni utilidad")
	}
	if tablero.Semana[0].Compras != nil || tablero.Lotes != nil || tablero.ConCaducidades {
		t.Fatal("sin compras.ver no deben salir compras ni lotes")
	}
	if tablero.Faltante != nil || tablero.Cajas != nil || tablero.PorValidar != nil {
		t.Fatal("sin caja.administrar ni precios.ver no deben salir cajas ni costos por validar")
	}
	if tablero.Mermas == nil || tablero.Mermas.Registros != 1 {
		t.Fatal("con inventario.ajustar las mermas se quedan")
	}
	sinMermas := Administrador{Mermas: &Mermas{}}
	Recortar(&sinMermas, Alcance{VerCostos: true})
	if sinMermas.Mermas != nil {
		t.Fatal("sin inventario.ajustar no deben salir mermas")
	}
}

func TestArmarVendedorAcumula(t *testing.T) {
	var horas HorasVendedor
	horas.Hoy[9], horas.Hoy[11] = 12000, 30000
	horas.Antes[9], horas.Antes[10], horas.Antes[20] = 20000, 10000, 4000
	horas.DiasAntes = 2
	utilidad := domain.Centavos(1)
	v := ArmarVendedor(Cifras{Vendido: 42000, Tickets: 4, Utilidad: &utilidad}, horas, 11)
	if v.Actual.Promedio != 10500 || v.Actual.Utilidad != nil {
		t.Fatalf("cifras: %+v", v.Actual)
	}
	if len(v.Hoy) != 12 || v.Hoy[8] != 0 || v.Hoy[9] != 12000 || v.Hoy[10] != 12000 || v.Hoy[11] != 42000 {
		t.Fatalf("hoy: %v", v.Hoy)
	}
	if len(v.Promedio) != 24 || v.Promedio[9] != 10000 || v.Promedio[10] != 15000 || v.Promedio[23] != 17000 {
		t.Fatalf("promedio: %v", v.Promedio)
	}
	sinHistorial := ArmarVendedor(Cifras{}, HorasVendedor{}, 3)
	if len(sinHistorial.Promedio) != 0 || len(sinHistorial.Hoy) != 4 {
		t.Fatalf("sin días anteriores: %+v", sinHistorial)
	}
}
