package archivo

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	dominio "tienda/backend/internal/domain/archivo"

	"github.com/google/uuid"
)

const (
	vigenciaFirma = 5 * time.Minute
	// esperaPendiente: lo que se firmó y nunca se confirmó.
	esperaPendiente = 24 * time.Hour
	// esperaSinVincular: lo comprobado que nadie usó, como un ticket sin compra.
	esperaSinVincular = 31 * 24 * time.Hour
	// esperaRetirado coincide con el bloqueo de 30 días del bucket.
	esperaRetirado = 30 * 24 * time.Hour
	loteLimpieza   = 200
	// maximoPendientesHora frena a quien pida firmas sin medida.
	maximoPendientesHora = 300
)

var (
	ErrNoDisponible  = errors.New("la carga de archivos no está disponible por ahora")
	ErrNoEncontrado  = errors.New("no encontramos el archivo")
	ErrNoRecibido    = errors.New("el archivo no terminó de subir; vuelve a intentarlo")
	ErrDemasiadas    = errors.New("hay demasiadas cargas sin terminar; espera un momento")
	ErrPesoConjunto  = errors.New("la imagen pesa más de 1 MB")
	ErrFaltanMedidas = errors.New("faltan tamaños de la imagen")
)

// EsRechazo indica que el archivo no se admite: repetir la misma subida no ayuda.
func EsRechazo(err error) bool {
	for _, motivo := range []error{dominio.ErrTipoNoPermitido, dominio.ErrDemasiadoGrande, dominio.ErrContenido, dominio.ErrMedidas, dominio.ErrMetadatos, ErrPesoConjunto, ErrFaltanMedidas} {
		if errors.Is(err, motivo) {
			return true
		}
	}
	return false
}

// Propietario identifica de quién es un archivo. Sin negocio es de la plataforma.
type Propietario struct {
	NegocioID *uuid.UUID
	UsuarioID uuid.UUID
}

type Repository interface {
	Crear(ctx context.Context, archivos []dominio.Archivo) error
	ContarPendientes(ctx context.Context, usuarioID uuid.UUID, desde time.Time) (int64, error)
	// PorGrupo devuelve los archivos del grupo que pertenecen a ese negocio (o a la plataforma) y clase.
	PorGrupo(ctx context.Context, negocioID *uuid.UUID, clase dominio.Clase, grupoID uuid.UUID) ([]dominio.Archivo, error)
	Guardar(ctx context.Context, archivo *dominio.Archivo) error
	// Vincular marca como usados todos los grupos listos y sin usar, o ninguno.
	Vincular(ctx context.Context, propietario Propietario, clase dominio.Clase, grupos []uuid.UUID, en time.Time) error
	Desvincular(ctx context.Context, grupos []uuid.UUID) error
	Retirar(ctx context.Context, clase dominio.Clase, negocioID *uuid.UUID, grupos []uuid.UUID, en time.Time) error
	PendientesAntesDe(ctx context.Context, limite time.Time, maximo int) ([]dominio.Archivo, error)
	RetirarSinVincular(ctx context.Context, limite, retiradoEn time.Time) error
	RetiradosAntesDe(ctx context.Context, limite time.Time, maximo int) ([]dominio.Archivo, error)
}

// Config describe qué depósitos están configurados.
type Config struct {
	Almacen AlmacenArchivos
	// URLPublica es la base del depósito público; vacía desactiva las imágenes de producto.
	URLPublica string
}

type Service struct {
	repo    Repository
	almacen AlmacenArchivos
	base    string
	ahora   func() time.Time
}

func NewService(repo Repository, config Config) *Service {
	return &Service{repo: repo, almacen: config.Almacen, base: strings.TrimRight(config.URLPublica, "/"), ahora: func() time.Time { return time.Now().UTC() }}
}

// Disponible indica si se puede subir esa clase de archivo.
func (s *Service) Disponible(clase dominio.Clase) bool {
	return s.almacen != nil && (!clase.Publica() || s.base != "")
}

// Anuncio es lo que el navegador va a subir.
type Anuncio struct {
	Tipo   string `json:"tipo"`
	Tamano int64  `json:"tamano"`
	Medida int    `json:"medida"`
}

// Firma permite subir un archivo directamente al almacén.
type Firma struct {
	GrupoID uuid.UUID `json:"id"`
	Medida  int       `json:"medida,omitempty"`
	URL     string    `json:"url"`
	Tipo    string    `json:"tipo"`
}

// FirmarSueltos firma archivos independientes, cada uno en su propio grupo.
func (s *Service) FirmarSueltos(ctx context.Context, dueno Propietario, clase dominio.Clase, anuncios []Anuncio) ([]Firma, error) {
	return s.firmar(ctx, dueno, clase, anuncios, func() uuid.UUID { return uuid.New() })
}

// FirmarImagen firma los tres tamaños de una misma imagen.
func (s *Service) FirmarImagen(ctx context.Context, dueno Propietario, clase dominio.Clase, anuncios []Anuncio) ([]Firma, error) {
	if err := tresMedidas(anuncios); err != nil {
		return nil, err
	}
	if clase == dominio.ClaseProducto {
		var total int64
		for _, anuncio := range anuncios {
			total += anuncio.Tamano
		}
		if total > dominio.MaximoFotoProducto {
			return nil, ErrPesoConjunto
		}
	}
	grupo := uuid.New()
	return s.firmar(ctx, dueno, clase, anuncios, func() uuid.UUID { return grupo })
}

func tresMedidas(anuncios []Anuncio) error {
	vistas := map[int]bool{}
	for _, anuncio := range anuncios {
		vistas[anuncio.Medida] = true
	}
	for _, medida := range dominio.Medidas {
		if !vistas[medida] {
			return ErrFaltanMedidas
		}
	}
	if len(anuncios) != len(dominio.Medidas) {
		return dominio.ErrMedidas
	}
	return nil
}

func (s *Service) firmar(ctx context.Context, dueno Propietario, clase dominio.Clase, anuncios []Anuncio, grupo func() uuid.UUID) ([]Firma, error) {
	if !s.Disponible(clase) {
		return nil, ErrNoDisponible
	}
	for _, anuncio := range anuncios {
		if err := dominio.ValidarAnuncio(clase, anuncio.Tipo, anuncio.Tamano, anuncio.Medida); err != nil {
			return nil, err
		}
	}
	// La carga del catálogo es masiva y solo la hace la plataforma.
	if dueno.NegocioID != nil {
		pendientes, err := s.repo.ContarPendientes(ctx, dueno.UsuarioID, s.ahora().Add(-time.Hour))
		if err != nil {
			return nil, err
		}
		if pendientes+int64(len(anuncios)) > maximoPendientesHora {
			return nil, ErrDemasiadas
		}
	}
	archivos := make([]dominio.Archivo, 0, len(anuncios))
	firmas := make([]Firma, 0, len(anuncios))
	for _, anuncio := range anuncios {
		archivo := dominio.Archivo{ID: uuid.New(), GrupoID: grupo(), NegocioID: dueno.NegocioID, SubidoPor: dueno.UsuarioID, Clase: clase,
			Estado: dominio.EstadoPendiente, Medida: anuncio.Medida, ClaveTemporal: "temporal/" + uuid.NewString(), Tipo: anuncio.Tipo, Tamano: anuncio.Tamano}
		url, err := s.almacen.FirmarSubida(ctx, archivo.ClaveTemporal, archivo.Tipo, archivo.Tamano, vigenciaFirma)
		if err != nil {
			return nil, fmt.Errorf("%w: %v", ErrNoDisponible, err)
		}
		archivos = append(archivos, archivo)
		firmas = append(firmas, Firma{GrupoID: archivo.GrupoID, Medida: archivo.Medida, URL: url, Tipo: archivo.Tipo})
	}
	if err := s.repo.Crear(ctx, archivos); err != nil {
		return nil, err
	}
	return firmas, nil
}

// Confirmar lee lo subido, comprueba el contenido y escribe la versión definitiva.
// Repetirla sobre un grupo ya confirmado devuelve lo mismo.
func (s *Service) Confirmar(ctx context.Context, dueno Propietario, clase dominio.Clase, grupoID uuid.UUID) ([]dominio.Archivo, error) {
	if !s.Disponible(clase) {
		return nil, ErrNoDisponible
	}
	archivos, err := s.repo.PorGrupo(ctx, dueno.NegocioID, clase, grupoID)
	if err != nil {
		return nil, err
	}
	if len(archivos) == 0 {
		return nil, ErrNoEncontrado
	}
	for _, archivo := range archivos {
		if archivo.SubidoPor != dueno.UsuarioID || (archivo.Estado != dominio.EstadoPendiente && archivo.Estado != dominio.EstadoListo) {
			return nil, ErrNoEncontrado
		}
	}
	// Se comprueban todos antes de escribir: una imagen no queda a medias en el bucket público.
	contenido := make([][]byte, len(archivos))
	if err := enParalelo(archivos, func(i int) (err error) {
		if archivos[i].Estado == dominio.EstadoPendiente {
			contenido[i], err = s.comprobado(ctx, clase, archivos[i])
		}
		return err
	}); err != nil {
		return nil, err
	}
	var total int64
	for i, archivo := range archivos {
		if contenido[i] == nil {
			total += archivo.Tamano
		} else {
			total += int64(len(contenido[i]))
		}
	}
	if clase == dominio.ClaseProducto && total > dominio.MaximoFotoProducto {
		return nil, ErrPesoConjunto
	}
	if err := enParalelo(archivos, func(i int) error {
		if contenido[i] == nil {
			return nil
		}
		archivo := &archivos[i]
		suma := sha256.Sum256(contenido[i])
		archivo.Huella, archivo.Tamano = hex.EncodeToString(suma[:]), int64(len(contenido[i]))
		archivo.Clave = s.clave(*archivo)
		if err := s.almacen.Guardar(ctx, deposito(clase), archivo.Clave, archivo.Tipo, contenido[i]); err != nil {
			return fmt.Errorf("%w: %v", ErrNoDisponible, err)
		}
		return nil
	}); err != nil {
		return nil, err
	}
	for i := range archivos {
		if contenido[i] == nil {
			continue
		}
		archivos[i].Estado = dominio.EstadoListo
		if err := s.repo.Guardar(ctx, &archivos[i]); err != nil {
			return nil, err
		}
	}
	// Si no se puede borrar, la regla de un día del bucket lo elimina.
	if err := enParalelo(archivos, func(i int) error {
		if contenido[i] == nil {
			return nil
		}
		return s.almacen.Borrar(ctx, Privado, archivos[i].ClaveTemporal)
	}); err != nil {
		log.Printf("archivos: no fue posible borrar un temporal: %v", err)
	}
	return archivos, nil
}

// comprobado lee lo subido y rechaza lo que no sea del tipo, peso y medida anunciados.
func (s *Service) comprobado(ctx context.Context, clase dominio.Clase, archivo dominio.Archivo) ([]byte, error) {
	datos, err := s.almacen.Leer(ctx, Privado, archivo.ClaveTemporal, dominio.Maximo(clase, archivo.Tipo))
	switch {
	case errors.Is(err, ErrObjetoNoExiste):
		return nil, ErrNoRecibido
	case errors.Is(err, ErrObjetoGrande):
		return nil, dominio.ErrDemasiadoGrande
	case err != nil:
		return nil, fmt.Errorf("%w: %v", ErrNoDisponible, err)
	}
	return datos, dominio.Comprobar(clase, archivo.Tipo, archivo.Medida, datos)
}

// enParalelo atiende a la vez los archivos de un grupo (a lo más tres) y espera a todos.
// Cada llamada a R2 es un viaje de red: en serie, confirmar una imagen tardaba casi tres segundos.
func enParalelo(archivos []dominio.Archivo, tarea func(i int) error) error {
	errores := make([]error, len(archivos))
	var espera sync.WaitGroup
	for i := range archivos {
		espera.Add(1)
		go func() {
			defer espera.Done()
			errores[i] = tarea(i)
		}()
	}
	espera.Wait()
	for _, err := range errores {
		if err != nil {
			return err
		}
	}
	return nil
}

// clave usa el id del archivo o del grupo: nunca se repite, así que nunca se sobrescribe otro objeto.
func (s *Service) clave(archivo dominio.Archivo) string {
	extension := dominio.Extension(archivo.Tipo)
	switch archivo.Clase {
	case dominio.ClaseCatalogo:
		return fmt.Sprintf("catalogo/%s-%d.%s", archivo.GrupoID, archivo.Medida, extension)
	case dominio.ClaseProducto:
		return fmt.Sprintf("productos/%s-%d.%s", archivo.GrupoID, archivo.Medida, extension)
	default:
		return fmt.Sprintf("negocios/%s/compras/%s/%s.%s", archivo.NegocioID, s.ahora().Format("2006/01"), archivo.ID, extension)
	}
}

func deposito(clase dominio.Clase) Deposito {
	if clase.Publica() {
		return Publico
	}
	return Privado
}

// URLPublica es la dirección fija de un archivo del depósito público.
func (s *Service) URLPublica(clave string) string {
	if clave == "" || s.base == "" {
		return ""
	}
	return s.base + "/" + clave
}

// Listos devuelve los archivos comprobados de un grupo de ese negocio.
func (s *Service) Listos(ctx context.Context, negocioID *uuid.UUID, clase dominio.Clase, grupoID uuid.UUID) ([]dominio.Archivo, error) {
	archivos, err := s.repo.PorGrupo(ctx, negocioID, clase, grupoID)
	if err != nil {
		return nil, err
	}
	if len(archivos) == 0 {
		return nil, ErrNoEncontrado
	}
	for _, archivo := range archivos {
		if archivo.Estado != dominio.EstadoListo {
			return nil, ErrNoEncontrado
		}
	}
	return archivos, nil
}

// EnlaceTemporal firma la lectura de un archivo privado. Quien llama ya comprobó el acceso.
func (s *Service) EnlaceTemporal(ctx context.Context, negocioID uuid.UUID, clase dominio.Clase, grupoID uuid.UUID) (string, error) {
	if s.almacen == nil {
		return "", ErrNoDisponible
	}
	archivos, err := s.Listos(ctx, &negocioID, clase, grupoID)
	if err != nil {
		return "", err
	}
	url, err := s.almacen.FirmarLectura(ctx, archivos[0].Clave, archivos[0].Tipo, vigenciaFirma)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrNoDisponible, err)
	}
	return url, nil
}

// Vincular marca los grupos como usados. Falla completo si alguno no es del propietario o ya se usó.
func (s *Service) Vincular(ctx context.Context, dueno Propietario, clase dominio.Clase, grupos []uuid.UUID) error {
	if len(grupos) == 0 {
		return nil
	}
	return s.repo.Vincular(ctx, dueno, clase, grupos, s.ahora())
}

// Desvincular deshace Vincular cuando no se pudo guardar el vínculo.
func (s *Service) Desvincular(ctx context.Context, grupos []uuid.UUID) error {
	return s.repo.Desvincular(ctx, grupos)
}

// Retirar oculta los grupos; se borran del almacén 30 días después.
func (s *Service) Retirar(ctx context.Context, clase dominio.Clase, negocioID *uuid.UUID, grupos []uuid.UUID) error {
	if len(grupos) == 0 {
		return nil
	}
	return s.repo.Retirar(ctx, clase, negocioID, grupos, s.ahora())
}

// Limpiar borra lo que nunca se confirmó, lo que nadie usó y lo retirado hace más de 30 días.
// Lo que el almacén no permita borrar se intenta de nuevo en la siguiente vuelta.
func (s *Service) Limpiar(ctx context.Context) error {
	if s.almacen == nil {
		return nil
	}
	ahora := s.ahora()
	pendientes, err := s.repo.PendientesAntesDe(ctx, ahora.Add(-esperaPendiente), loteLimpieza)
	if err != nil {
		return err
	}
	fallos := 0
	for i := range pendientes {
		if !s.borrar(ctx, &pendientes[i], Privado, pendientes[i].ClaveTemporal) {
			fallos++
		}
	}
	if err := s.repo.RetirarSinVincular(ctx, ahora.Add(-esperaSinVincular), ahora.Add(-esperaRetirado)); err != nil {
		return err
	}
	retirados, err := s.repo.RetiradosAntesDe(ctx, ahora.Add(-esperaRetirado), loteLimpieza)
	if err != nil {
		return err
	}
	for i := range retirados {
		if !s.borrar(ctx, &retirados[i], deposito(retirados[i].Clase), retirados[i].Clave) {
			fallos++
		}
	}
	if fallos > 0 {
		return fmt.Errorf("quedaron %d archivos sin borrar", fallos)
	}
	return nil
}

func (s *Service) borrar(ctx context.Context, archivo *dominio.Archivo, lugar Deposito, clave string) bool {
	if clave != "" {
		if err := s.almacen.Borrar(ctx, lugar, clave); err != nil && !errors.Is(err, ErrObjetoNoExiste) {
			log.Printf("archivos: no fue posible borrar %s: %v", archivo.ID, err)
			return false
		}
	}
	archivo.Estado = dominio.EstadoBorrado
	return s.repo.Guardar(ctx, archivo) == nil
}
