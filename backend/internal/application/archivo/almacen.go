// Package archivo firma subidas, comprueba lo recibido y administra la vida de cada archivo.
package archivo

import (
	"context"
	"errors"
	"time"
)

// Deposito distingue el bucket privado del que tiene dirección fija.
type Deposito int

const (
	Privado Deposito = iota
	Publico
)

var (
	// ErrObjetoNoExiste: la clave no está en el almacén.
	ErrObjetoNoExiste = errors.New("el objeto no existe en el almacén")
	// ErrObjetoGrande: el objeto supera lo que se permitió leer.
	ErrObjetoGrande = errors.New("el objeto supera el tamaño permitido")
)

// AlmacenArchivos guarda objetos por clave. Lo implementa infraestructura con R2.
type AlmacenArchivos interface {
	// FirmarSubida devuelve una dirección PUT que solo acepta ese tipo y ese tamaño, en el depósito privado.
	FirmarSubida(ctx context.Context, clave, tipo string, tamano int64, vigencia time.Duration) (string, error)
	// FirmarLectura devuelve una dirección GET temporal del depósito privado.
	FirmarLectura(ctx context.Context, clave, tipo string, vigencia time.Duration) (string, error)
	Leer(ctx context.Context, deposito Deposito, clave string, maximo int64) ([]byte, error)
	Guardar(ctx context.Context, deposito Deposito, clave, tipo string, datos []byte) error
	Borrar(ctx context.Context, deposito Deposito, clave string) error
}
