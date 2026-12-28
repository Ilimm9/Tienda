package bitacora

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	bitacoraapp "tienda/backend/internal/application/bitacora"
	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/bitacora"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type accesoFalso []uuid.UUID

func (a accesoFalso) SucursalesAccesibles(context.Context, uuid.UUID, uuid.UUID) ([]uuid.UUID, error) {
	return a, nil
}

type permisosFalsos []string

func (p permisosFalsos) PermisosEfectivos(context.Context, uuid.UUID, uuid.UUID) ([]string, error) {
	return p, nil
}

type repoFalso struct {
	filtro   bitacoraapp.Filtro
	guardado []bitacora.Evento
}

func (r *repoFalso) Listar(_ uuid.UUID, filtro bitacoraapp.Filtro, _ *bitacoraapp.Corte, _ int) ([]bitacoraapp.Accion, error) {
	r.filtro = filtro
	costo := domain.Centavos(12345)
	return []bitacoraapp.Accion{{ID: "1", CreadoEn: time.Now(), Accion: "merma", Importe: &costo, EsCosto: true}}, nil
}
func (r *repoFalso) Personas(uuid.UUID) ([]bitacoraapp.Persona, error) { return nil, nil }
func (r *repoFalso) Foto(bitacora.Entidad, uuid.UUID, uuid.UUID) (*bitacora.Foto, error) {
	return nil, nil
}
func (r *repoFalso) Guardar(evento bitacora.Evento) error {
	r.guardado = append(r.guardado, evento)
	return nil
}

func TestListarBitacora(t *testing.T) {
	gin.SetMode(gin.TestMode)
	sucursal := uuid.New()
	llamar := func(consulta string, permisos ...string) (*httptest.ResponseRecorder, *repoFalso) {
		repo := &repoFalso{}
		h := NewHandler(bitacoraapp.NewService(repo), accesoFalso{sucursal}, permisosFalsos(permisos))
		router := gin.New()
		router.Use(func(c *gin.Context) { c.Set("authenticated_user_id", uuid.New()) })
		router.GET("/:negocioId/bitacora", h.Listar)
		respuesta := httptest.NewRecorder()
		router.ServeHTTP(respuesta, httptest.NewRequest(http.MethodGet, "/"+uuid.NewString()+"/bitacora?"+consulta, nil))
		return respuesta, repo
	}
	for nombre, caso := range map[string]struct {
		consulta string
		permisos []string
		estado   int
	}{
		"sin permiso":       {"periodo=hoy", []string{"ventas.ver", "precios.ver"}, 403},
		"con permiso":       {"periodo=hoy", []string{"bitacora.ver"}, 200},
		"periodo inválido":  {"periodo=siglo", []string{"bitacora.ver"}, 400},
		"grupo inválido":    {"periodo=hoy&grupo=x", []string{"bitacora.ver"}, 400},
		"cursor inválido":   {"periodo=hoy&cursor=x", []string{"bitacora.ver"}, 400},
		"persona inválida":  {"periodo=hoy&usuario_id=x", []string{"bitacora.ver"}, 400},
		"sucursal no suya":  {"periodo=hoy&sucursal_id=" + uuid.NewString(), []string{"bitacora.ver"}, 404},
		"sucursal asignada": {"periodo=hoy&sucursal_id=" + sucursal.String(), []string{"bitacora.ver"}, 200},
	} {
		if respuesta, _ := llamar(caso.consulta, caso.permisos...); respuesta.Code != caso.estado {
			t.Errorf("%s: estado %d, se esperaba %d", nombre, respuesta.Code, caso.estado)
		}
	}
	if r, _ := llamar("periodo=hoy", "bitacora.ver"); strings.Contains(r.Body.String(), "123.45") {
		t.Error("muestra costos sin permiso")
	}
	if r, _ := llamar("periodo=hoy", "bitacora.ver", "precios.ver"); !strings.Contains(r.Body.String(), "123.45") {
		t.Error("oculta costos a quien puede verlos")
	}
	if _, repo := llamar("periodo=hoy&sucursal_id="+sucursal.String(), "bitacora.ver"); repo.filtro.Generales {
		t.Error("una sucursal no debe incluir los cambios generales")
	}
}

func TestRegistraAltasConLaAnotacionDelHandler(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, caso := range []struct{ estado, eventos int }{{201, 1}, {400, 0}} {
		repo := &repoFalso{}
		h := NewHandler(bitacoraapp.NewService(repo), nil, nil)
		router := gin.New()
		router.Use(func(c *gin.Context) { c.Set("authenticated_user_id", uuid.New()) })
		router.POST("/:negocioId/proveedores", h.Registra(bitacora.ProveedorCreado, bitacora.EntidadProveedor, ""), func(c *gin.Context) {
			transport.AnotarBitacora(c, transport.Anotacion{Descripcion: "Distribuidora"})
			c.Status(caso.estado)
		})
		router.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/"+uuid.NewString()+"/proveedores", nil))
		if len(repo.guardado) != caso.eventos {
			t.Errorf("estado %d dejó %d eventos", caso.estado, len(repo.guardado))
		}
	}
}
