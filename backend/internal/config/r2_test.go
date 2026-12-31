package config

import (
	"fmt"
	"strings"
	"testing"
)

func TestR2EsOpcionalYNoImprimeLlaves(t *testing.T) {
	if (R2Config{}).Disponible() || (R2Config{}).validate("production") != nil {
		t.Fatal("sin R2 la configuración debe ser válida y la carga quedar desactivada")
	}
	r2 := R2Config{Endpoint: "https://r2.example", Bucket: "privado", AccessKeyID: "identificador-x", SecretAccessKey: "secreto-x"}
	if !r2.Disponible() || r2.ImagenesDisponibles() {
		t.Fatal("con el bucket privado solo funcionan los tickets")
	}
	for _, formato := range []string{"%v", "%+v", "%#v", "%s"} {
		if texto := fmt.Sprintf(formato, Config{R2: r2}); strings.Contains(texto, "secreto-x") || strings.Contains(texto, "identificador-x") {
			t.Fatalf("%s muestra las llaves", formato)
		}
	}
}

func TestR2RechazaConfiguracionPeligrosa(t *testing.T) {
	base := R2Config{Endpoint: "https://r2.example", Bucket: "privado", AccessKeyID: "a", SecretAccessKey: "b", BucketImagenes: "publico", ImagenesURL: "https://imagenes.example"}
	if err := base.validate("production"); err != nil {
		t.Fatal(err)
	}
	mismo := base
	mismo.BucketImagenes = mismo.Bucket
	sinHTTPS := base
	sinHTTPS.ImagenesURL = "http://imagenes.example"
	incompleta := base
	incompleta.ImagenesURL = "imagenes.example"
	for nombre, caso := range map[string]R2Config{"mismo bucket": mismo, "sin https": sinHTTPS, "sin esquema": incompleta} {
		if caso.validate("production") == nil {
			t.Errorf("%s debía rechazarse", nombre)
		}
	}
	if sinHTTPS.validate("development") != nil {
		t.Error("en desarrollo se admite http")
	}
}
