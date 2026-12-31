package archivo

import (
	"bytes"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func fotoJPEG(t *testing.T, ancho, alto int) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, image.NewGray(image.Rect(0, 0, ancho, alto)), nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestComprobarContenido(t *testing.T) {
	jpg := fotoJPEG(t, 100, 60)
	conExif := append([]byte{0xFF, 0xD8, 0xFF, 0xE1, 0x00, 0x08, 'E', 'x', 'i', 'f', 0, 0}, jpg[2:]...)
	var p bytes.Buffer
	if err := png.Encode(&p, image.NewGray(image.Rect(0, 0, 20, 20))); err != nil {
		t.Fatal(err)
	}
	pdf := []byte("%PDF-1.7\n1 0 obj\nendobj\n%%EOF\n")
	for nombre, caso := range map[string]struct {
		clase  Clase
		tipo   string
		medida int
		datos  []byte
		quiere error
	}{
		"foto de ticket":                  {ClaseTicket, TipoJPEG, 0, jpg, nil},
		"PNG de ticket":                   {ClaseTicket, TipoPNG, 0, p.Bytes(), nil},
		"PDF de ticket":                   {ClaseTicket, TipoPDF, 0, pdf, nil},
		"HTML disfrazado de JPG":          {ClaseTicket, TipoJPEG, 0, []byte("<html><script>alert(1)</script></html>"), ErrContenido},
		"HTML con firma de JPG":           {ClaseTicket, TipoJPEG, 0, append([]byte{0xFF, 0xD8, 0xFF}, []byte("<html>")...), ErrContenido},
		"HTML con PDF escondido":          {ClaseTicket, TipoPDF, 0, []byte("<html>%PDF-1.7 %%EOF</html>"), ErrContenido},
		"SVG":                             {ClaseTicket, TipoPNG, 0, []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`), ErrContenido},
		"PDF anunciado como foto":         {ClaseTicket, TipoJPEG, 0, pdf, ErrTipoNoPermitido},
		"foto cortada":                    {ClaseTicket, TipoJPEG, 0, jpg[:len(jpg)/2], ErrContenido},
		"ticket enorme":                   {ClaseTicket, TipoJPEG, 0, fotoJPEG(t, 2401, 10), ErrMedidas},
		"PDF como foto de producto":       {ClaseProducto, TipoPDF, 512, pdf, ErrTipoNoPermitido},
		"foto propia":                     {ClaseProducto, TipoJPEG, 128, jpg, nil},
		"foto propia más grande":          {ClaseProducto, TipoJPEG, 88, jpg, ErrMedidas},
		"foto propia con datos de cámara": {ClaseProducto, TipoJPEG, 128, conExif, ErrMetadatos},
		"catálogo solo admite WebP":       {ClaseCatalogo, TipoJPEG, 88, jpg, ErrTipoNoPermitido},
		"vacío":                           {ClaseTicket, TipoJPEG, 0, nil, ErrContenido},
	} {
		if err := Comprobar(caso.clase, caso.tipo, caso.medida, caso.datos); !errors.Is(err, caso.quiere) {
			t.Errorf("%s: obtuve %v, esperaba %v", nombre, err, caso.quiere)
		}
	}
}

func TestValidarAnuncio(t *testing.T) {
	for nombre, caso := range map[string]struct {
		clase  Clase
		tipo   string
		tamano int64
		medida int
		quiere error
	}{
		"foto al límite":      {ClaseTicket, TipoJPEG, MaximoFotoTicket, 0, nil},
		"foto de más":         {ClaseTicket, TipoJPEG, MaximoFotoTicket + 1, 0, ErrDemasiadoGrande},
		"PDF al límite":       {ClaseTicket, TipoPDF, MaximoPDF, 0, nil},
		"PDF de más":          {ClaseTicket, TipoPDF, MaximoPDF + 1, 0, ErrDemasiadoGrande},
		"SVG":                 {ClaseTicket, "image/svg+xml", 10, 0, ErrTipoNoPermitido},
		"vacío":               {ClaseTicket, TipoJPEG, 0, 0, ErrContenido},
		"producto sin medida": {ClaseProducto, TipoWebP, 10, 0, ErrMedidas},
		"medida desconocida":  {ClaseCatalogo, TipoWebP, 10, 44, ErrMedidas},
	} {
		if err := ValidarAnuncio(caso.clase, caso.tipo, caso.tamano, caso.medida); !errors.Is(err, caso.quiere) {
			t.Errorf("%s: obtuve %v, esperaba %v", nombre, err, caso.quiere)
		}
	}
}
