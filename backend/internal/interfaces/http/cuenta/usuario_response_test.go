package cuenta

import (
	"errors"
	"net/http/httptest"
	"testing"

	cuentadomain "tienda/backend/internal/domain/cuenta"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type perfilesStub struct {
	perfil *cuentadomain.PerfilUsuario
	err    error
}

func (s perfilesStub) PerfilDeUsuario(uuid.UUID) (*cuentadomain.PerfilUsuario, error) {
	return s.perfil, s.err
}

func TestUsuarioResponseIncluyeNombreDelPerfil(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("GET", "/", nil)
	handler := (&AuthHandler{}).WithPerfiles(perfilesStub{perfil: &cuentadomain.PerfilUsuario{Nombres: "Ana", PrimerApellido: "Ruiz"}})

	respuesta := handler.usuarioResponse(c, uuid.New(), "ana@ejemplo.com")

	if respuesta["nombres"] != "Ana" || respuesta["primer_apellido"] != "Ruiz" || respuesta["correo"] != "ana@ejemplo.com" {
		t.Fatalf("respuesta sin perfil esperado: %#v", respuesta)
	}
}

func TestUsuarioResponseSinPerfilConservaCorreo(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("GET", "/", nil)

	for _, stub := range []perfilesStub{{}, {err: errors.New("falla")}} {
		respuesta := (&AuthHandler{}).WithPerfiles(stub).usuarioResponse(c, uuid.New(), "ana@ejemplo.com")
		if _, existe := respuesta["nombres"]; existe || respuesta["correo"] != "ana@ejemplo.com" {
			t.Fatalf("sin perfil no debe agregar nombres: %#v", respuesta)
		}
	}
}
