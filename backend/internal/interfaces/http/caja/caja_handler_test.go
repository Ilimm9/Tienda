package caja

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	cajaapp "tienda/backend/internal/application/caja"
	"tienda/backend/internal/domain"
	cajadomain "tienda/backend/internal/domain/caja"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type sucursalesFalsas []uuid.UUID

func (s sucursalesFalsas) SucursalesAccesibles(context.Context, uuid.UUID, uuid.UUID) ([]uuid.UUID, error) {
	return s, nil
}

type permisosFalsos []string

func (p permisosFalsos) PermisosEfectivos(context.Context, uuid.UUID, uuid.UUID) ([]string, error) {
	return p, nil
}

// repoFalso solo implementa lo que usan estas rutas.
type repoFalso struct{ cajaapp.Repository }

func sesionDePrueba() cajadomain.Sesion {
	s := cajadomain.Sesion{ID: uuid.New(), Caja: "Caja 1", Fondo: 50000, VentasEfectivo: 230000, Salidas: 100000}
	s.Contar(178000)
	return s
}
func (repoFalso) Abiertas(cajaapp.Acceso) ([]cajadomain.Sesion, error) {
	return []cajadomain.Sesion{sesionDePrueba()}, nil
}
func (repoFalso) SinCaja(cajaapp.Acceso) (cajaapp.SinCaja, error) { return cajaapp.SinCaja{}, nil }
func (repoFalso) Cerrar(cajaapp.Acceso, uuid.UUID, domain.Centavos, *string) (cajadomain.Sesion, error) {
	return sesionDePrueba(), nil
}

func TestElCajeroNoRecibeLoEsperado(t *testing.T) {
	gin.SetMode(gin.TestMode)
	llamar := func(permiso, metodo, ruta, cuerpo string) *httptest.ResponseRecorder {
		h := NewHandler(cajaapp.NewService(repoFalso{}, nil), sucursalesFalsas{uuid.New()}, permisosFalsos{permiso})
		router := gin.New()
		router.Use(func(c *gin.Context) { c.Set("authenticated_user_id", uuid.New()) })
		base := "/negocios/:negocioId"
		router.GET(base+"/cajas", h.Cajas)
		router.GET(base+"/cajas/cortes", h.Cortes)
		router.GET(base+"/cajas/cortes/exportar", h.ExportarCortes)
		router.GET(base+"/cajas/sesiones", h.Abiertas)
		router.POST(base+"/cajas/sesiones", h.Abrir)
		router.POST(base+"/cajas/sesiones/:sesionId/movimientos", h.Mover)
		router.POST(base+"/cajas/sesiones/:sesionId/cerrar", h.Cerrar)
		r := httptest.NewRecorder()
		router.ServeHTTP(r, httptest.NewRequest(metodo, "/negocios/"+uuid.NewString()+ruta, strings.NewReader(cuerpo)))
		return r
	}
	cerrar := "/cajas/sesiones/" + uuid.NewString() + "/cerrar"
	secretos := []string{"esperado", "diferencia", "fondo", "ventas_efectivo", "salidas", "entradas", "movimientos", "sin_caja"}
	for _, r := range []*httptest.ResponseRecorder{
		llamar("caja.contar", http.MethodGet, "/cajas/sesiones", ""),
		llamar("ventas.registrar", http.MethodGet, "/cajas/sesiones", ""),
		llamar("caja.contar", http.MethodPost, cerrar, `{"contado":1780}`),
	} {
		if r.Code != http.StatusOK {
			t.Fatalf("estado %d: %s", r.Code, r.Body)
		}
		for _, secreto := range secretos {
			if strings.Contains(r.Body.String(), secreto) {
				t.Fatalf("el cajero recibió %s: %s", secreto, r.Body)
			}
		}
	}
	if r := llamar("caja.administrar", http.MethodPost, cerrar, `{"contado":1780}`); !strings.Contains(r.Body.String(), `"diferencia":-20.00`) {
		t.Fatalf("quien administra sí ve la diferencia: %s", r.Body)
	}
	for _, ruta := range [][2]string{
		{http.MethodGet, "/cajas"}, {http.MethodGet, "/cajas/cortes"}, {http.MethodGet, "/cajas/cortes/exportar"},
		{http.MethodPost, "/cajas/sesiones"}, {http.MethodPost, strings.Replace(cerrar, "cerrar", "movimientos", 1)},
	} {
		if r := llamar("caja.contar", ruta[0], ruta[1], `{}`); r.Code != http.StatusForbidden {
			t.Fatalf("%s %s responde %d", ruta[0], ruta[1], r.Code)
		}
	}
	if r := llamar("ventas.registrar", http.MethodPost, cerrar, `{"contado":1}`); r.Code != http.StatusForbidden {
		t.Fatalf("cobrar no basta para cerrar: %d", r.Code)
	}
}
