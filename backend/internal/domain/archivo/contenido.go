package archivo

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	_ "image/jpeg" // decodificadores para comprobar que la imagen abre de verdad
	_ "image/png"
	"slices"

	_ "golang.org/x/image/webp"
)

const (
	TipoJPEG = "image/jpeg"
	TipoPNG  = "image/png"
	TipoWebP = "image/webp"
	TipoPDF  = "application/pdf"

	MaximoFotoTicket int64 = 3 << 20
	MaximoPDF        int64 = 10 << 20
	// MaximoFotoProducto es la suma de los tres tamaños de una foto propia.
	MaximoFotoProducto  int64 = 1 << 20
	MaximoCatalogo      int64 = 1 << 20
	ladoMaximoTicket          = 2400
	MedidaGrande              = 512
	MedidaMediana             = 128
	MedidaChica               = 88
	toleranciaFinPDF          = 2048
	toleranciaInicioPDF       = 1024
)

// Medidas son los tres tamaños de toda imagen de producto.
var Medidas = []int{MedidaGrande, MedidaMediana, MedidaChica}

var (
	ErrTipoNoPermitido = errors.New("este tipo de archivo no se admite")
	ErrDemasiadoGrande = errors.New("el archivo pesa más de lo permitido")
	ErrContenido       = errors.New("el archivo no es una imagen o PDF válido")
	ErrMedidas         = errors.New("la imagen no tiene las medidas esperadas")
	ErrMetadatos       = errors.New("la imagen conserva datos de la cámara; vuelve a elegirla")
)

var tiposPorClase = map[Clase][]string{
	ClaseTicket:   {TipoJPEG, TipoPNG, TipoWebP, TipoPDF},
	ClaseProducto: {TipoJPEG, TipoPNG, TipoWebP},
	ClaseCatalogo: {TipoWebP},
}

// Maximo es el peso admitido para un archivo de esa clase y tipo.
func Maximo(clase Clase, tipo string) int64 {
	switch {
	case clase == ClaseTicket && tipo == TipoPDF:
		return MaximoPDF
	case clase == ClaseTicket:
		return MaximoFotoTicket
	case clase == ClaseProducto:
		return MaximoFotoProducto
	default:
		return MaximoCatalogo
	}
}

// ValidarAnuncio revisa lo que el navegador dice que va a subir, antes de firmar.
func ValidarAnuncio(clase Clase, tipo string, tamano int64, medida int) error {
	if !slices.Contains(tiposPorClase[clase], tipo) {
		return ErrTipoNoPermitido
	}
	if tamano <= 0 {
		return ErrContenido
	}
	if tamano > Maximo(clase, tipo) {
		return ErrDemasiadoGrande
	}
	if clase.Publica() && !slices.Contains(Medidas, medida) {
		return ErrMedidas
	}
	return nil
}

// Extension es la terminación de la clave definitiva; nunca sale del nombre original.
func Extension(tipo string) string {
	return map[string]string{TipoJPEG: "jpg", TipoPNG: "png", TipoWebP: "webp", TipoPDF: "pdf"}[tipo]
}

// Comprobar revisa los bytes recibidos: tipo real, peso, que la imagen abra completa y sus medidas.
// El tipo declarado y la extensión no cuentan.
func Comprobar(clase Clase, tipoAnunciado string, medida int, datos []byte) error {
	tipo := TipoReal(datos)
	if tipo == "" {
		return ErrContenido
	}
	if tipo != tipoAnunciado || !slices.Contains(tiposPorClase[clase], tipo) {
		return ErrTipoNoPermitido
	}
	if int64(len(datos)) > Maximo(clase, tipo) {
		return ErrDemasiadoGrande
	}
	if tipo == TipoPDF {
		return nil
	}
	// Primero solo el encabezado: evita reservar memoria para una imagen con medidas enormes.
	config, _, err := image.DecodeConfig(bytes.NewReader(datos))
	if err != nil || config.Width < 1 || config.Height < 1 {
		return ErrContenido
	}
	ancho, alto := config.Width, config.Height
	switch clase {
	case ClaseTicket:
		if max(ancho, alto) > ladoMaximoTicket {
			return ErrMedidas
		}
	case ClaseCatalogo:
		if ancho != medida || alto != medida {
			return ErrMedidas
		}
	default:
		if max(ancho, alto) > medida {
			return ErrMedidas
		}
	}
	if _, _, err := image.Decode(bytes.NewReader(datos)); err != nil {
		return ErrContenido
	}
	// Las fotos propias quedan públicas: no deben llevar ubicación ni datos del teléfono.
	if clase == ClaseProducto && conMetadatos(tipo, datos) {
		return ErrMetadatos
	}
	return nil
}

// TipoReal reconoce el formato por su contenido; devuelve vacío si no es uno admitido.
func TipoReal(datos []byte) string {
	switch {
	case bytes.HasPrefix(datos, []byte{0xFF, 0xD8, 0xFF}):
		return TipoJPEG
	case bytes.HasPrefix(datos, []byte("\x89PNG\r\n\x1a\n")):
		return TipoPNG
	case len(datos) >= 12 && string(datos[:4]) == "RIFF" && string(datos[8:12]) == "WEBP":
		return TipoWebP
	case esPDF(datos):
		return TipoPDF
	}
	return ""
}

func esPDF(datos []byte) bool {
	inicio := datos[:min(len(datos), toleranciaInicioPDF)]
	fin := datos[max(0, len(datos)-toleranciaFinPDF):]
	posicion := bytes.Index(inicio, []byte("%PDF-"))
	// Antes del encabezado solo se toleran espacios o la marca de orden de bytes.
	return posicion >= 0 && len(bytes.Trim(inicio[:posicion], "\xef\xbb\xbf \t\r\n\x00")) == 0 && bytes.Contains(fin, []byte("%%EOF"))
}

func conMetadatos(tipo string, datos []byte) bool {
	switch tipo {
	case TipoJPEG:
		for i := 2; i+4 <= len(datos) && datos[i] == 0xFF; {
			marca := datos[i+1]
			if marca == 0xDA {
				return false
			}
			if marca == 0xE1 {
				return true
			}
			i += 2 + int(binary.BigEndian.Uint16(datos[i+2:]))
		}
	case TipoWebP:
		for i := 12; i+8 <= len(datos); {
			if nombre := string(datos[i : i+4]); nombre == "EXIF" || nombre == "XMP " {
				return true
			}
			largo := int(binary.LittleEndian.Uint32(datos[i+4:]))
			i += 8 + largo + largo%2
		}
	case TipoPNG:
		for i := 8; i+8 <= len(datos); {
			switch string(datos[i+4 : i+8]) {
			case "eXIf", "iTXt", "tEXt", "zTXt":
				return true
			}
			i += 12 + int(binary.BigEndian.Uint32(datos[i:]))
		}
	}
	return false
}
