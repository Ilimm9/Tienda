package archivo

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	aplicacion "tienda/backend/internal/application/archivo"
	"tienda/backend/internal/config"

	"github.com/google/uuid"
)

// TestR2DeDesarrollo usa el bucket real y solo corre con R2_PRUEBA_REAL=1. Exige un bucket `-dev` y borra lo que crea.
func TestR2DeDesarrollo(t *testing.T) {
	if os.Getenv("R2_PRUEBA_REAL") != "1" {
		t.Skip("R2_PRUEBA_REAL no está activada")
	}
	cfg := config.R2Config{Endpoint: os.Getenv("R2_ENDPOINT"), Bucket: os.Getenv("R2_BUCKET"), AccessKeyID: os.Getenv("R2_ACCESS_KEY_ID"), SecretAccessKey: os.Getenv("R2_SECRET_ACCESS_KEY")}
	if !cfg.Disponible() || !strings.HasSuffix(cfg.Bucket, "-dev") {
		t.Fatal("la prueba solo puede usar un bucket terminado en -dev")
	}
	r2 := NewR2(R2Config{Endpoint: cfg.Endpoint, AccessKeyID: cfg.AccessKeyID, SecretAccessKey: cfg.SecretAccessKey, BucketPrivado: cfg.Bucket})
	ctx, cancelar := context.WithTimeout(context.Background(), time.Minute)
	defer cancelar()
	clave := "temporal/" + uuid.NewString()
	t.Cleanup(func() {
		if err := r2.Borrar(context.Background(), aplicacion.Privado, clave); err != nil {
			t.Errorf("quedó un objeto de prueba sin borrar: %v", err)
		}
	})
	contenido := []byte("contenido de prueba")

	if _, err := r2.Leer(ctx, aplicacion.Privado, clave, 100); !errors.Is(err, aplicacion.ErrObjetoNoExiste) {
		t.Fatalf("leer una clave inexistente: %v", err)
	}
	url, err := r2.FirmarSubida(ctx, clave, "image/webp", int64(len(contenido)), 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if estado := enviar(t, url, "image/webp", append([]byte("de más "), contenido...)); estado < 400 {
		t.Fatalf("R2 aceptó un tamaño distinto al firmado: %d", estado)
	}
	if estado := enviar(t, url, "text/html", contenido); estado < 400 {
		t.Fatalf("R2 aceptó un tipo distinto al firmado: %d", estado)
	}
	if estado := enviar(t, url, "image/webp", contenido); estado != http.StatusOK {
		t.Fatalf("subida firmada: %d", estado)
	}
	if datos, err := r2.Leer(ctx, aplicacion.Privado, clave, 100); err != nil || !bytes.Equal(datos, contenido) {
		t.Fatalf("lectura: %q %v", datos, err)
	}
	if _, err := r2.Leer(ctx, aplicacion.Privado, clave, 5); !errors.Is(err, aplicacion.ErrObjetoGrande) {
		t.Fatalf("límite de lectura: %v", err)
	}
	if err := r2.Guardar(ctx, aplicacion.Privado, clave, "application/pdf", contenido); err != nil {
		t.Fatal(err)
	}
	lectura, err := r2.FirmarLectura(ctx, clave, "application/pdf", 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	respuesta, err := http.Get(lectura)
	if err != nil {
		t.Fatal(err)
	}
	defer respuesta.Body.Close()
	if datos, _ := io.ReadAll(respuesta.Body); respuesta.StatusCode != http.StatusOK || !bytes.Equal(datos, contenido) || respuesta.Header.Get("Content-Type") != "application/pdf" {
		t.Fatalf("lectura firmada: %d %s", respuesta.StatusCode, respuesta.Header.Get("Content-Type"))
	}
	sinFirma, err := http.Get(strings.SplitN(lectura, "?", 2)[0])
	if err != nil {
		t.Fatal(err)
	}
	sinFirma.Body.Close()
	if sinFirma.StatusCode < 400 {
		t.Fatalf("el ticket se abre sin firma: %d", sinFirma.StatusCode)
	}
}

func enviar(t *testing.T, url, tipo string, datos []byte) int {
	t.Helper()
	peticion, err := http.NewRequest(http.MethodPut, url, bytes.NewReader(datos))
	if err != nil {
		t.Fatal(err)
	}
	peticion.Header.Set("Content-Type", tipo)
	respuesta, err := http.DefaultClient.Do(peticion)
	if err != nil {
		t.Fatal(err)
	}
	respuesta.Body.Close()
	return respuesta.StatusCode
}
