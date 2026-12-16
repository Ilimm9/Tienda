package compra

import (
	"errors"
	"fmt"
	"strings"
)

// ValidarDocumento revisa el tipo y devuelve el folio limpio. Sin comprobante lo devuelve vacío:
// el folio lo asigna el sistema y se ignora el que llegue.
func ValidarDocumento(tipo, folio string) (string, error) {
	switch tipo {
	case DocumentoSinComprobante:
		return "", nil
	case DocumentoTicket, DocumentoFactura:
		if folio = strings.TrimSpace(folio); folio == "" {
			return "", errors.New("el folio es obligatorio")
		}
		return folio, nil
	}
	return "", errors.New("el tipo de documento no es válido")
}

// FormatoFolioInterno es el folio de una compra sin comprobante: SC-000001.
func FormatoFolioInterno(numero int64) string { return fmt.Sprintf("SC-%06d", numero) }

// NombreDocumento es el texto del Excel: «TICKET A1» o «SIN COMPROBANTE SC-000001».
func NombreDocumento(tipo, folio string) string {
	return strings.ReplaceAll(tipo, "_", " ") + " " + folio
}
