package database

import (
	"errors"
	"strings"
	"sync"
	"testing"

	precioapp "tienda/backend/internal/application/precio"
	preciodomain "tienda/backend/internal/domain/precio"
	negocioinfra "tienda/backend/internal/infrastructure/negocio"

	"github.com/google/uuid"
)

func renglonDe(p precioapp.PropuestaResumen, precio float64) precioapp.AutorizarRenglonInput {
	return precioapp.AutorizarRenglonInput{PropuestaID: p.ID, AutorizarInput: precioapp.AutorizarInput{Costo: p.CostoCapturado, PrecioVenta: precio}}
}

func revisionDe(t *testing.T, err error) *precioapp.ErrRevision {
	t.Helper()
	var revision *precioapp.ErrRevision
	if !errors.As(err, &revision) {
		t.Fatalf("se esperaba una revisión: %v", err)
	}
	return revision
}

func (f *comprasFixture) historial(t *testing.T, propuestaID uuid.UUID) []preciodomain.HistorialCostoPrecioSucursal {
	t.Helper()
	var eventos []preciodomain.HistorialCostoPrecioSucursal
	if err := f.db.Where("propuesta_id = ?", propuestaID).Find(&eventos).Error; err != nil {
		t.Fatal(err)
	}
	return eventos
}

func TestRevisarAntesDeValidar(t *testing.T) {
	f := nuevoComprasFixture(t)
	n, u := f.negocio.ID, f.usuario.ID

	// ticketDeCinco deja 5 renglones por validar con costo vigente igual al comprado, salvo lo que cambie la prueba.
	ticketDeCinco := func(t *testing.T, fecha string) (uuid.UUID, []precioapp.PropuestaResumen) {
		t.Helper()
		f.fijarPrecio(t, "Gomilocas", 20, 28)
		f.fijarPrecio(t, "Leche", 21, 27)
		f.fijarPrecio(t, "Arroz", 10, 15)
		input := f.entrada(f.renglon("Gomilocas", 240, tasa(0), tasa(0)), f.renglon("Leche", 252, tasa(0), tasa(0)), f.renglon("Arroz", 120, tasa(0), tasa(0)),
			f.renglon("Gomilocas", 240, tasa(0), tasa(0)), f.renglon("Leche", 252, tasa(0), tasa(0)))
		input.FechaRecepcion = fecha
		compra := f.comprar(t, input)
		items := make([]precioapp.PropuestaResumen, 0, 5)
		for _, detalle := range compra.Detalles {
			items = append(items, f.pendiente(t, detalle.ID))
		}
		return compra.ID, items
	}

	t.Run("ticket de 5 con uno bajo costo: dice cuál, valida ninguno y con motivo valida los 5", func(t *testing.T) {
		compraID, items := ticketDeCinco(t, "2026-12-01")
		renglones := []precioapp.AutorizarRenglonInput{renglonDe(items[0], 28), renglonDe(items[1], 27), renglonDe(items[2], 9), renglonDe(items[3], 28), renglonDe(items[4], 27)}
		validar := func() error {
			_, err := f.precios.AuthorizePurchase(n, u, compraID, precioapp.AutorizarCompraInput{Renglones: renglones})
			return err
		}
		revision := revisionDe(t, validar())
		if revision.Codigo() != precioapp.RevisarBajoCosto || len(revision.Productos) != 1 || revision.Productos[0].Producto != "Arroz" || revision.Productos[0].PropuestaID != items[2].ID {
			t.Fatalf("revisión: %+v", revision)
		}
		renglones[2].ConfirmarBajoCosto, renglones[2].Motivo = true, "   "
		if revision := revisionDe(t, validar()); revision.Codigo() != precioapp.RevisarBajoCosto {
			t.Fatalf("sin motivo: %+v", revision)
		}
		for _, item := range items {
			if p := f.propuesta(t, item.CompraDetalleID); p.Estado != preciodomain.EstadoPendiente {
				t.Fatalf("se validó una parte: %+v", p)
			}
		}
		renglones[2].Motivo = strings.Repeat("á", 501)
		if err := validar(); err == nil || !strings.Contains(err.Error(), "500") {
			t.Fatalf("motivo largo: %v", err)
		}
		renglones[2].Motivo = " Caducidad cercana "
		if err := validar(); err != nil {
			t.Fatal(err)
		}
		if p := f.vigente(t, "Arroz"); p.PrecioVenta != 9 {
			t.Fatalf("vigente: %+v", p)
		}
		if e := f.historial(t, items[2].ID); len(e) != 1 || e[0].Motivo == nil || *e[0].Motivo != "Caducidad cercana" || *e[0].UsuarioID != u {
			t.Fatalf("historial bajo costo: %+v", e)
		}
		if e := f.historial(t, items[0].ID); len(e) != 1 || e[0].Motivo != nil {
			t.Fatalf("el motivo solo va en el bajo costo: %+v", e)
		}
	})

	t.Run("el aviso nombra a todos los afectados y un precio en $0 nunca se valida", func(t *testing.T) {
		compraID, items := ticketDeCinco(t, "2026-12-02")
		renglones := []precioapp.AutorizarRenglonInput{renglonDe(items[0], 5), renglonDe(items[1], 0), renglonDe(items[2], 9), renglonDe(items[3], 28), renglonDe(items[4], 27)}
		// Ni confirmando se acepta $0, ni lo que redondea a $0.
		renglones[1].ConfirmarBajoCosto, renglones[1].ConfirmarCosto, renglones[1].Motivo = true, true, "Regalo"
		for _, precio := range []float64{0, 0.004} {
			renglones[1].PrecioVenta = precio
			_, err := f.precios.AuthorizePurchase(n, u, compraID, precioapp.AutorizarCompraInput{Renglones: renglones})
			revision := revisionDe(t, err)
			if revision.Codigo() != precioapp.RevisarPrecioCero || len(revision.Productos) != 3 || !strings.Contains(err.Error(), "Falta el precio de Leche.") ||
				!strings.Contains(err.Error(), "Gomilocas") || !strings.Contains(err.Error(), "Arroz") {
				t.Fatalf("revisión: %v", err)
			}
		}
		if _, err := f.precios.Authorize(n, u, items[1].ID, renglones[1].AutorizarInput); revisionDe(t, err).Codigo() != precioapp.RevisarPrecioCero {
			t.Fatalf("un solo renglón: %v", err)
		}
	})

	t.Run("el cambio de costo pide confirmar desde el aviso de la sucursal, al subir y al bajar", func(t *testing.T) {
		dia := 3
		casos := []struct {
			costo float64
			pide  bool
		}{{11.49, false}, {11.5, true}, {8.51, false}, {8.5, true}}
		for _, caso := range casos {
			f.fijarPrecio(t, "Arroz", 10, 15)
			item := f.pendiente(t, f.recibir(t, "2026-12-0"+string(rune('0'+dia)), "Arroz", caso.costo).Detalles[0].ID)
			dia++
			_, err := f.precios.Authorize(n, u, item.ID, renglonDe(item, 15).AutorizarInput)
			if !caso.pide {
				if err != nil {
					t.Fatalf("%v: %v", caso.costo, err)
				}
				continue
			}
			if revision := revisionDe(t, err); revision.Codigo() != precioapp.RevisarCosto || *revision.Productos[0].CostoAnterior != 10 {
				t.Fatalf("%v: %+v", caso.costo, revision)
			}
			confirmado := renglonDe(item, 15).AutorizarInput
			confirmado.ConfirmarCosto = true
			if _, err := f.precios.Authorize(n, u, item.ID, confirmado); err != nil {
				t.Fatalf("%v confirmado: %v", caso.costo, err)
			}
		}
	})

	t.Run("dos personas validan a la vez: una sola queda y la otra se entera", func(t *testing.T) {
		compraID, items := ticketDeCinco(t, "2026-12-10")
		var renglones []precioapp.AutorizarRenglonInput
		for _, item := range items {
			renglones = append(renglones, renglonDe(item, 40))
		}
		// La segunda persona manda los renglones al revés: el orden de bloqueo no depende de la pantalla.
		alReves := make([]precioapp.AutorizarRenglonInput, len(renglones))
		for i, r := range renglones {
			alReves[len(renglones)-1-i] = r
		}
		errores := make([]error, 2)
		salida := make(chan struct{})
		var espera sync.WaitGroup
		for i, lista := range [][]precioapp.AutorizarRenglonInput{renglones, alReves} {
			espera.Add(1)
			go func() {
				defer espera.Done()
				<-salida
				if i == 0 {
					_, errores[i] = f.precios.AuthorizePurchase(n, u, compraID, precioapp.AutorizarCompraInput{Renglones: lista})
				} else {
					_, errores[i] = f.precios.AuthorizeSelection(n, u, precioapp.AutorizarCompraInput{Renglones: lista})
				}
			}()
		}
		close(salida)
		espera.Wait()
		if (errores[0] == nil) == (errores[1] == nil) {
			t.Fatalf("debe validar exactamente una: %v / %v", errores[0], errores[1])
		}
		if !errors.Is(errors.Join(errores...), precioapp.ErrNoPendiente) {
			t.Fatalf("la otra debe saber que ya se validó: %v", errores)
		}
		for _, item := range items {
			if e := f.historial(t, item.ID); len(e) != 1 {
				t.Fatalf("historial de %s: %d eventos", item.Producto, len(e))
			}
		}
	})

	t.Run("el sabor de una caja surtida dice piezas y no cajas", func(t *testing.T) {
		detalle := f.recibir(t, "2026-12-11", "Leche", 21).Detalles[0]
		if err := f.db.Exec(`UPDATE compras_proveedor_detalles SET caja_surtida_id = gen_random_uuid(), cantidad_empaques = 10 WHERE id = ?`, detalle.ID).Error; err != nil {
			t.Fatal(err)
		}
		if nota := f.pendiente(t, detalle.ID).Nota; !strings.HasPrefix(nota, "Caja surtida · 10 piezas") || strings.Contains(nota, "×") {
			t.Fatalf("nota: %q", nota)
		}
	})

	t.Run("el contexto entrega la zona horaria del negocio", func(t *testing.T) {
		if err := f.db.Exec(`INSERT INTO membresias_negocio (id, negocio_id, usuario_id, tipo_miembro, estado) VALUES (gen_random_uuid(), ?, ?, 'propietario', 'activo')`, n, u).Error; err != nil {
			t.Fatal(err)
		}
		for guardada, esperada := range map[string]string{"America/Tijuana": "America/Tijuana", "America/Cancun": "America/Cancun", "": "America/Mexico_City"} {
			if err := f.db.Exec(`UPDATE negocios SET zona_horaria = ? WHERE id = ?`, guardada, n).Error; err != nil {
				t.Fatal(err)
			}
			opciones, err := negocioinfra.NewContextoRepository(f.db).ListarOpcionesContexto(t.Context(), u)
			if err != nil || len(opciones) != 1 || opciones[0].ZonaHoraria != esperada {
				t.Fatalf("zona %q: %+v %v", guardada, opciones, err)
			}
		}
	})
}
