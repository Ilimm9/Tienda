package negocio

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"testing"
	application "tienda/backend/internal/application/negocio"
	"time"
)

func TestReenvioVigenteRespondeConflicto(t *testing.T) {
	r := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(r)
	fecha := time.Now().UTC()
	responderErrorInvitacion(c, &application.InvitacionAunVigente{ReenviarEn: fecha})
	var body struct {
		Mensaje    string    `json:"mensaje"`
		ReenviarEn time.Time `json:"reenviar_en"`
	}
	if err := json.Unmarshal(r.Body.Bytes(), &body); err != nil || r.Code != http.StatusConflict || body.Mensaje != application.ErrInvitacionAunVigente.Error() || !body.ReenviarEn.Equal(fecha) {
		t.Fatalf("respuesta de reenvío incorrecta: %d %v", r.Code, err)
	}
}
