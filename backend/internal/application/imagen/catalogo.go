// Package imagen administra el catálogo de imágenes de Stockion y lo ofrece a los negocios.
package imagen

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"unicode/utf8"

	archivoapp "tienda/backend/internal/application/archivo"
	archivodominio "tienda/backend/internal/domain/archivo"
	dominio "tienda/backend/internal/domain/imagen"

	"github.com/google/uuid"
)

const (
	// maximoLote de imágenes por petición: tres tamaños cada una, cerca de 50 firmas.
	maximoLote      = 17
	maximoSeleccion = 1000
	porPagina       = 60
)

const (
	ResultadoSubir       = "SUBIR"
	ResultadoNueva       = "NUEVA"
	ResultadoVersion     = "VERSION"
	ResultadoIgual       = "IGUAL"
	ResultadoActualizada = "ACTUALIZADA"
	ResultadoRepetida    = "REPETIDA"
	ResultadoRechazada   = "RECHAZADA"
)

var ErrLote = fmt.Errorf("prepara entre 1 y %d imágenes por lote", maximoLote)

// Archivos es el contrato con el dominio `archivo`.
type Archivos interface {
	Disponible(clase archivodominio.Clase) bool
	FirmarImagen(ctx context.Context, dueno archivoapp.Propietario, clase archivodominio.Clase, anuncios []archivoapp.Anuncio) ([]archivoapp.Firma, error)
	Confirmar(ctx context.Context, dueno archivoapp.Propietario, clase archivodominio.Clase, grupoID uuid.UUID) ([]archivodominio.Archivo, error)
	Listos(ctx context.Context, negocioID *uuid.UUID, clase archivodominio.Clase, grupoID uuid.UUID) ([]archivodominio.Archivo, error)
	Vincular(ctx context.Context, dueno archivoapp.Propietario, clase archivodominio.Clase, grupos []uuid.UUID) error
	Desvincular(ctx context.Context, grupos []uuid.UUID) error
	Retirar(ctx context.Context, clase archivodominio.Clase, negocioID *uuid.UUID, grupos []uuid.UUID) error
	URLPublica(clave string) string
}

// Auditoria deja constancia de los cambios del catálogo en la bitácora de plataforma.
type Auditoria interface {
	RegistrarCambio(ctx context.Context, usuarioID uuid.UUID, accion, detalle string) error
}

type CarpetaVista struct {
	dominio.Carpeta
	// Imagenes cuenta las de la carpeta y las de sus subcarpetas.
	Imagenes int `json:"imagenes"`
}

type Filtro struct {
	CarpetaID *uuid.UUID
	Texto     string
	Estado    string
	SinCodigo bool
	// Subcarpetas incluye todo lo que hay debajo de la carpeta.
	Subcarpetas bool
	Pagina      int
	PorPagina   int
}

// Guardado es lo que cambió al guardar una imagen subida.
type Guardado struct {
	Resultado string
	Avisos    []string
}

type Repository interface {
	// Carpetas cuenta solo las publicadas cuando `publicadas` es verdadero.
	Carpetas(ctx context.Context, publicadas bool) ([]CarpetaVista, error)
	CrearCarpeta(ctx context.Context, carpeta *dominio.Carpeta) error
	CambiarCarpeta(ctx context.Context, id uuid.UUID, nombre *string, mover bool, padreID *uuid.UUID) (dominio.Carpeta, error)
	EliminarCarpeta(ctx context.Context, id uuid.UUID) (dominio.Carpeta, error)
	// AsegurarRuta crea las carpetas que falten bajo `base` y devuelve la última.
	AsegurarRuta(ctx context.Context, base *uuid.UUID, ruta []string) (*uuid.UUID, error)

	Listar(ctx context.Context, filtro Filtro) ([]dominio.Imagen, int64, error)
	PorNombres(ctx context.Context, nombres []string) (map[string]dominio.Imagen, error)
	PorHuellas(ctx context.Context, huellas []string) (map[string]dominio.Imagen, error)
	PorID(ctx context.Context, id uuid.UUID) (dominio.Imagen, error)
	// PorCodigos solo considera imágenes publicadas.
	PorCodigos(ctx context.Context, codigos []string) (map[string]dominio.Imagen, error)
	// GuardarSubida crea la imagen o su nueva versión; decide repetidas y cambios dentro de una transacción.
	GuardarSubida(ctx context.Context, imagen dominio.Imagen, codigos []string, aprobada bool) (Guardado, error)
	// Completar agrega códigos y llena los datos vacíos, sin tocar lo que alguien corrigió a mano.
	Completar(ctx context.Context, imagenID uuid.UUID, datos dominio.Imagen, codigos []string, aprobada bool) (bool, []string, error)
	Editar(ctx context.Context, id uuid.UUID, descripcion string, codigos []string) error
	Mover(ctx context.Context, ids []uuid.UUID, carpetaID *uuid.UUID) (int64, error)
	CambiarEstado(ctx context.Context, ids []uuid.UUID, estado string) (int64, error)
}

type CatalogoService struct {
	repo      Repository
	archivos  Archivos
	auditoria Auditoria
}

func NewCatalogoService(repo Repository, archivos Archivos, auditoria Auditoria) *CatalogoService {
	return &CatalogoService{repo: repo, archivos: archivos, auditoria: auditoria}
}

// ImagenVista es lo que reciben las pantallas; nunca las claves del almacén.
type ImagenVista struct {
	ID           uuid.UUID  `json:"id"`
	CarpetaID    *uuid.UUID `json:"carpeta_id"`
	Nombre       string     `json:"nombre"`
	Descripcion  string     `json:"descripcion"`
	Codigos      []string   `json:"codigos"`
	Contenido    *float64   `json:"contenido"`
	Unidad       *string    `json:"unidad"`
	Envase       *string    `json:"envase"`
	Retornable   bool       `json:"retornable"`
	Estado       string     `json:"estado"`
	URL          string     `json:"url"`
	MedianaURL   string     `json:"mediana_url"`
	MiniaturaURL string     `json:"miniatura_url"`
}

func (s *CatalogoService) vista(imagen dominio.Imagen) ImagenVista {
	codigos := make([]string, 0, len(imagen.Codigos))
	for _, codigo := range imagen.Codigos {
		codigos = append(codigos, codigo.Codigo)
	}
	return ImagenVista{ID: imagen.ID, CarpetaID: imagen.CarpetaID, Nombre: imagen.NombreBase, Descripcion: imagen.Descripcion, Codigos: codigos,
		Contenido: imagen.Contenido, Unidad: imagen.Unidad, Envase: imagen.Envase, Retornable: imagen.Retornable, Estado: imagen.Estado,
		URL: s.archivos.URLPublica(imagen.ClaveGrande), MedianaURL: s.archivos.URLPublica(imagen.ClaveMediana), MiniaturaURL: s.archivos.URLPublica(imagen.ClaveChica)}
}

type Pagina struct {
	Items     []ImagenVista `json:"items"`
	Total     int64         `json:"total"`
	Pagina    int           `json:"pagina"`
	PorPagina int           `json:"por_pagina"`
}

func (s *CatalogoService) CargaDisponible() bool {
	return s.archivos.Disponible(archivodominio.ClaseCatalogo)
}

func (s *CatalogoService) Carpetas(ctx context.Context, publicadas bool) ([]CarpetaVista, error) {
	return s.repo.Carpetas(ctx, publicadas)
}

func (s *CatalogoService) Listar(ctx context.Context, filtro Filtro) (Pagina, error) {
	filtro.Texto = strings.TrimSpace(filtro.Texto)
	filtro.Pagina = max(filtro.Pagina, 1)
	filtro.PorPagina = porPagina
	if filtro.Estado != "" && !estadoValido(filtro.Estado) {
		return Pagina{}, dominio.ErrEstadoInvalido
	}
	imagenes, total, err := s.repo.Listar(ctx, filtro)
	if err != nil {
		return Pagina{}, err
	}
	pagina := Pagina{Items: make([]ImagenVista, 0, len(imagenes)), Total: total, Pagina: filtro.Pagina, PorPagina: filtro.PorPagina}
	for _, imagen := range imagenes {
		pagina.Items = append(pagina.Items, s.vista(imagen))
	}
	return pagina, nil
}

// ListarPublicadas es lo único que ve un negocio.
func (s *CatalogoService) ListarPublicadas(ctx context.Context, filtro Filtro) (Pagina, error) {
	filtro.Estado, filtro.Subcarpetas, filtro.SinCodigo = dominio.EstadoPublicada, true, false
	return s.Listar(ctx, filtro)
}

func estadoValido(estado string) bool {
	return slices.Contains([]string{dominio.EstadoPorRevisar, dominio.EstadoPublicada, dominio.EstadoArchivada}, estado)
}

func nombreCarpeta(nombre string) (string, error) {
	nombre = strings.Join(strings.Fields(nombre), " ")
	if nombre == "" || utf8.RuneCountInString(nombre) > 120 {
		return "", dominio.ErrCarpetaNombre
	}
	return nombre, nil
}

func (s *CatalogoService) CrearCarpeta(ctx context.Context, usuarioID uuid.UUID, nombre string, padreID *uuid.UUID) (dominio.Carpeta, error) {
	nombre, err := nombreCarpeta(nombre)
	if err != nil {
		return dominio.Carpeta{}, err
	}
	carpeta := dominio.Carpeta{Nombre: nombre, PadreID: padreID}
	if err := s.repo.CrearCarpeta(ctx, &carpeta); err != nil {
		return dominio.Carpeta{}, err
	}
	s.auditar(ctx, usuarioID, "imagen_carpeta_creada", nombre)
	return carpeta, nil
}

// CambiarCarpeta renombra o mueve. `mover` distingue «llevar a la raíz» de «no cambiar de lugar».
func (s *CatalogoService) CambiarCarpeta(ctx context.Context, usuarioID, id uuid.UUID, nombre *string, mover bool, padreID *uuid.UUID) (dominio.Carpeta, error) {
	if nombre != nil {
		limpio, err := nombreCarpeta(*nombre)
		if err != nil {
			return dominio.Carpeta{}, err
		}
		nombre = &limpio
	}
	carpeta, err := s.repo.CambiarCarpeta(ctx, id, nombre, mover, padreID)
	if err == nil {
		s.auditar(ctx, usuarioID, "imagen_carpeta_cambiada", carpeta.Nombre)
	}
	return carpeta, err
}

func (s *CatalogoService) EliminarCarpeta(ctx context.Context, usuarioID, id uuid.UUID) error {
	carpeta, err := s.repo.EliminarCarpeta(ctx, id)
	if err == nil {
		s.auditar(ctx, usuarioID, "imagen_carpeta_eliminada", carpeta.Nombre)
	}
	return err
}

// Datos describe una imagen por subir. Sale de catalogo.json o, sin él, del nombre del archivo.
type Datos struct {
	Nombre      string   `json:"nombre"`
	Descripcion string   `json:"descripcion"`
	Codigos     []string `json:"codigos"`
	Contenido   *float64 `json:"contenido"`
	Unidad      *string  `json:"unidad"`
	Envase      *string  `json:"envase"`
	Retornable  bool     `json:"retornable"`
	Aprobada    bool     `json:"aprobada"`
	// Ruta son las carpetas donde queda si es nueva. Una que ya existe no cambia de lugar.
	Ruta []string `json:"ruta"`
}

func (d *Datos) limpiar() ([]string, error) {
	if !dominio.NombreBaseValido(d.Nombre) {
		return nil, dominio.ErrNombreBase
	}
	d.Descripcion = strings.TrimSpace(d.Descripcion)
	if utf8.RuneCountInString(d.Descripcion) > 255 {
		return nil, dominio.ErrDescripcionLarga
	}
	if len(d.Ruta) > dominio.NivelesMaximos {
		return nil, dominio.ErrCarpetaProfunda
	}
	for i, nombre := range d.Ruta {
		limpio, err := nombreCarpeta(nombre)
		if err != nil {
			return nil, err
		}
		d.Ruta[i] = limpio
	}
	d.Unidad, d.Envase = corto(d.Unidad, 20), corto(d.Envase, 40)
	if d.Contenido != nil && (*d.Contenido <= 0 || *d.Contenido >= 1e9) {
		d.Contenido = nil
	}
	return dominio.LimpiarCodigos(d.Codigos)
}

func corto(texto *string, maximo int) *string {
	if texto == nil {
		return nil
	}
	limpio := strings.TrimSpace(*texto)
	if limpio == "" || utf8.RuneCountInString(limpio) > maximo {
		return nil
	}
	return &limpio
}

func (d Datos) imagen() dominio.Imagen {
	return dominio.Imagen{NombreBase: d.Nombre, Descripcion: d.Descripcion, Contenido: d.Contenido, Unidad: d.Unidad, Envase: d.Envase, Retornable: d.Retornable}
}

type AnuncioImagen struct {
	archivoapp.Anuncio
	Huella string `json:"huella"`
}

type Preparar struct {
	Datos
	Archivos []AnuncioImagen `json:"archivos"`
}

type Preparada struct {
	Nombre       string             `json:"nombre"`
	Resultado    string             `json:"resultado"`
	Mensaje      string             `json:"mensaje,omitempty"`
	Reintentable bool               `json:"reintentable"`
	GrupoID      *uuid.UUID         `json:"id,omitempty"`
	Firmas       []archivoapp.Firma `json:"firmas,omitempty"`
}

// PrepararLote compara cada imagen con el catálogo y firma solo lo nuevo o cambiado.
// El problema de una no detiene a las demás.
func (s *CatalogoService) PrepararLote(ctx context.Context, usuarioID uuid.UUID, lote []Preparar) ([]Preparada, error) {
	if len(lote) == 0 || len(lote) > maximoLote {
		return nil, ErrLote
	}
	if !s.CargaDisponible() {
		return nil, archivoapp.ErrNoDisponible
	}
	nombres, huellas := []string{}, []string{}
	for _, item := range lote {
		nombres = append(nombres, item.Nombre)
		if huella := huellaDe(item, archivodominio.MedidaGrande); huella != "" {
			huellas = append(huellas, huella)
		}
	}
	porNombre, err := s.repo.PorNombres(ctx, nombres)
	if err != nil {
		return nil, err
	}
	porHuella, err := s.repo.PorHuellas(ctx, huellas)
	if err != nil {
		return nil, err
	}
	resultado := make([]Preparada, 0, len(lote))
	for _, item := range lote {
		resultado = append(resultado, s.preparar(ctx, usuarioID, item, porNombre, porHuella))
	}
	return resultado, nil
}

func (s *CatalogoService) preparar(ctx context.Context, usuarioID uuid.UUID, item Preparar, porNombre, porHuella map[string]dominio.Imagen) Preparada {
	salida := Preparada{Nombre: item.Nombre}
	codigos, err := item.limpiar()
	if err != nil {
		salida.Resultado, salida.Mensaje = ResultadoRechazada, err.Error()
		return salida
	}
	existente, existe := porNombre[item.Nombre]
	if existe && existente.HuellaVersion == versionAnunciada(item) {
		cambio, avisos, err := s.repo.Completar(ctx, existente.ID, item.imagen(), codigos, item.Aprobada)
		if err != nil {
			return s.fallo(salida, err)
		}
		salida.Resultado, salida.Mensaje = ResultadoIgual, strings.Join(avisos, " ")
		if cambio {
			salida.Resultado = ResultadoActualizada
			s.auditar(ctx, usuarioID, "imagen_datos_actualizados", item.Nombre)
		}
		return salida
	}
	if otra, repetida := porHuella[huellaDe(item, archivodominio.MedidaGrande)]; repetida && otra.NombreBase != item.Nombre {
		salida.Resultado, salida.Mensaje = ResultadoRepetida, "Es el mismo dibujo que «"+otra.Descripcion+"»."
		return salida
	}
	anuncios := make([]archivoapp.Anuncio, 0, len(item.Archivos))
	for _, archivo := range item.Archivos {
		anuncios = append(anuncios, archivo.Anuncio)
	}
	firmas, err := s.archivos.FirmarImagen(ctx, archivoapp.Propietario{UsuarioID: usuarioID}, archivodominio.ClaseCatalogo, anuncios)
	if err != nil {
		return s.fallo(salida, err)
	}
	salida.Resultado, salida.Firmas, salida.GrupoID = ResultadoSubir, firmas, &firmas[0].GrupoID
	return salida
}

func (s *CatalogoService) fallo(salida Preparada, err error) Preparada {
	salida.Resultado = ResultadoRechazada
	if archivoapp.EsRechazo(err) {
		salida.Mensaje = err.Error()
		return salida
	}
	log.Printf("catálogo de imágenes: %v", err)
	salida.Mensaje, salida.Reintentable = "No fue posible prepararla.", true
	return salida
}

func huellaDe(item Preparar, medida int) string {
	for _, archivo := range item.Archivos {
		if archivo.Medida == medida {
			return strings.ToLower(archivo.Huella)
		}
	}
	return ""
}

func versionAnunciada(item Preparar) string {
	return huellaDe(item, archivodominio.MedidaGrande) + huellaDe(item, archivodominio.MedidaMediana) + huellaDe(item, archivodominio.MedidaChica)
}

// Confirmar comprueba lo subido y lo incorpora al catálogo. Se puede repetir sin duplicar.
func (s *CatalogoService) Confirmar(ctx context.Context, usuarioID, grupoID uuid.UUID, carpetaBase *uuid.UUID, datos Datos) (Preparada, error) {
	codigos, err := datos.limpiar()
	if err != nil {
		return Preparada{}, err
	}
	dueno := archivoapp.Propietario{UsuarioID: usuarioID}
	archivos, err := s.archivos.Confirmar(ctx, dueno, archivodominio.ClaseCatalogo, grupoID)
	if err != nil {
		return Preparada{}, err
	}
	imagen := datos.imagen()
	if imagen.Descripcion == "" {
		imagen.Descripcion = dominio.DescripcionDesdeNombre(datos.Nombre)
	}
	imagen.GrupoID, imagen.SubidaPor = grupoID, usuarioID
	huellas := map[int]string{}
	for _, archivo := range archivos {
		huellas[archivo.Medida] = archivo.Huella
		switch archivo.Medida {
		case archivodominio.MedidaGrande:
			imagen.ClaveGrande, imagen.Huella = archivo.Clave, archivo.Huella
		case archivodominio.MedidaMediana:
			imagen.ClaveMediana = archivo.Clave
		case archivodominio.MedidaChica:
			imagen.ClaveChica = archivo.Clave
		}
	}
	imagen.HuellaVersion = huellas[archivodominio.MedidaGrande] + huellas[archivodominio.MedidaMediana] + huellas[archivodominio.MedidaChica]
	if imagen.CarpetaID, err = s.repo.AsegurarRuta(ctx, carpetaBase, datos.Ruta); err != nil {
		return Preparada{}, err
	}
	salida := Preparada{Nombre: datos.Nombre, GrupoID: &grupoID}
	// Se marca como usada antes de guardarla: al revés, un corte dejaría una imagen visible que la limpieza borraría.
	// Si ya estaba marcada es una repetición de esta misma llamada.
	err = s.archivos.Vincular(ctx, dueno, archivodominio.ClaseCatalogo, []uuid.UUID{grupoID})
	marcada := err == nil
	if err != nil && !errors.Is(err, archivoapp.ErrNoEncontrado) {
		return Preparada{}, err
	}
	guardado, err := s.repo.GuardarSubida(ctx, imagen, codigos, datos.Aprobada)
	enUso := err == nil && (guardado.Resultado == ResultadoNueva || guardado.Resultado == ResultadoVersion)
	if marcada && !enUso {
		if liberar := s.archivos.Desvincular(ctx, []uuid.UUID{grupoID}); liberar != nil {
			log.Printf("catálogo de imágenes: no fue posible liberar una subida: %v", liberar)
		}
	}
	if err != nil {
		return Preparada{}, err
	}
	salida.Resultado, salida.Mensaje = guardado.Resultado, strings.Join(guardado.Avisos, " ")
	if enUso {
		accion := "imagen_subida"
		if guardado.Resultado == ResultadoVersion {
			accion = "imagen_version_nueva"
		}
		s.auditar(ctx, usuarioID, accion, datos.Nombre)
	}
	return salida, nil
}

func (s *CatalogoService) Editar(ctx context.Context, usuarioID, id uuid.UUID, descripcion string, codigos []string) (ImagenVista, error) {
	descripcion = strings.TrimSpace(descripcion)
	if descripcion == "" || utf8.RuneCountInString(descripcion) > 255 {
		return ImagenVista{}, dominio.ErrDescripcionLarga
	}
	limpios, err := dominio.LimpiarCodigos(codigos)
	if err != nil {
		return ImagenVista{}, err
	}
	if err := s.repo.Editar(ctx, id, descripcion, limpios); err != nil {
		return ImagenVista{}, err
	}
	imagen, err := s.repo.PorID(ctx, id)
	if err != nil {
		return ImagenVista{}, err
	}
	s.auditar(ctx, usuarioID, "imagen_editada", imagen.NombreBase+": "+strings.Join(limpios, ", "))
	return s.vista(imagen), nil
}

func validarSeleccion(ids []uuid.UUID) error {
	if len(ids) == 0 {
		return dominio.ErrSinSeleccion
	}
	if len(ids) > maximoSeleccion {
		return dominio.ErrSeleccionExcesiva
	}
	return nil
}

func (s *CatalogoService) Mover(ctx context.Context, usuarioID uuid.UUID, ids []uuid.UUID, carpetaID *uuid.UUID) (int64, error) {
	if err := validarSeleccion(ids); err != nil {
		return 0, err
	}
	total, err := s.repo.Mover(ctx, ids, carpetaID)
	if err == nil && total > 0 {
		s.auditar(ctx, usuarioID, "imagenes_movidas", fmt.Sprintf("%d imágenes", total))
	}
	return total, err
}

func (s *CatalogoService) CambiarEstado(ctx context.Context, usuarioID uuid.UUID, ids []uuid.UUID, estado string) (int64, error) {
	if err := validarSeleccion(ids); err != nil {
		return 0, err
	}
	if !estadoValido(estado) {
		return 0, dominio.ErrEstadoInvalido
	}
	total, err := s.repo.CambiarEstado(ctx, ids, estado)
	if err == nil && total > 0 {
		s.auditar(ctx, usuarioID, "imagenes_estado", fmt.Sprintf("%d imágenes a %s", total, estado))
	}
	return total, err
}

func (s *CatalogoService) auditar(ctx context.Context, usuarioID uuid.UUID, accion, detalle string) {
	if letras := []rune(detalle); len(letras) > 500 {
		detalle = string(letras[:500])
	}
	if err := s.auditoria.RegistrarCambio(ctx, usuarioID, accion, detalle); err != nil {
		log.Printf("catálogo de imágenes: no fue posible registrar %s: %v", accion, err)
	}
}
