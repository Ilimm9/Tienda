package caja

import (
	"context"
	"errors"
	"net/http"
	"time"

	cajaapp "tienda/backend/internal/application/caja"
	"tienda/backend/internal/domain"
	cajadomain "tienda/backend/internal/domain/caja"
	negociodomain "tienda/backend/internal/domain/negocio"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// Sucursales es el contrato hacia `negocio`: dónde puede operar el usuario.
type Sucursales interface {
	SucursalesAccesibles(ctx context.Context, usuarioID, negocioID uuid.UUID) ([]uuid.UUID, error)
}

type Permisos interface {
	PermisosEfectivos(ctx context.Context, usuarioID, negocioID uuid.UUID) ([]string, error)
}

type Handler struct {
	service    *cajaapp.Service
	sucursales Sucursales
	permisos   Permisos
}

func NewHandler(service *cajaapp.Service, sucursales Sucursales, permisos Permisos) *Handler {
	return &Handler{service: service, sucursales: sucursales, permisos: permisos}
}

// SesionCajero es lo único que recibe quien no administra: sin fondo, ventas, esperado ni diferencia.
type SesionCajero struct {
	ID         uuid.UUID `json:"id"`
	CajaID     uuid.UUID `json:"caja_id"`
	Caja       string    `json:"caja"`
	SucursalID uuid.UUID `json:"sucursal_id"`
	Estado     string    `json:"estado"`
	AbiertaEn  time.Time `json:"abierta_en"`
	AbiertaPor string    `json:"abierta_por"`
}

func presentar(a cajaapp.Acceso, s cajadomain.Sesion) any {
	if a.Administra {
		return s
	}
	return SesionCajero{ID: s.ID, CajaID: s.CajaID, Caja: s.Caja, SucursalID: s.SucursalID, Estado: s.Estado, AbiertaEn: s.AbiertaEn, AbiertaPor: s.AbiertaPor}
}

// acceso exige alguno de los permisos y resuelve sucursales; responde el error y `false` si no procede.
func (h *Handler) acceso(c *gin.Context, requeridos ...string) (cajaapp.Acceso, bool) {
	var a cajaapp.Acceso
	negocioID, ok := id(c, "negocioId")
	if !ok {
		return a, false
	}
	usuarioID, ok := transport.AuthenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"codigo": "SESION_REQUERIDA", "mensaje": "Sesión requerida"})
		return a, false
	}
	codigos, err := h.permisos.PermisosEfectivos(c.Request.Context(), usuarioID, negocioID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible comprobar tus permisos"})
		return a, false
	}
	permitido := false
	for _, codigo := range codigos {
		a.Administra = a.Administra || codigo == negociodomain.PermisoCajaAdministrar
		for _, requerido := range requeridos {
			permitido = permitido || codigo == requerido
		}
	}
	if !permitido {
		c.JSON(http.StatusForbidden, gin.H{"codigo": "ACCESO_DENEGADO", "mensaje": "No tienes permiso para realizar esta acción."})
		return a, false
	}
	a.NegocioID, a.UsuarioID = negocioID, usuarioID
	if a.Sucursales, err = h.sucursales.SucursalesAccesibles(c.Request.Context(), usuarioID, negocioID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible comprobar el acceso a la sucursal"})
		return a, false
	}
	return a, true
}

// enSucursal limita el acceso a una sucursal; vacía conserva todas las accesibles.
func enSucursal(c *gin.Context, a *cajaapp.Acceso, texto string) (uuid.UUID, bool) {
	if texto == "" {
		return uuid.Nil, true
	}
	sucursalID, err := uuid.Parse(texto)
	if err == nil {
		for _, permitida := range a.Sucursales {
			if permitida == sucursalID {
				a.Sucursales = []uuid.UUID{sucursalID}
				return sucursalID, true
			}
		}
	}
	c.JSON(http.StatusNotFound, gin.H{"mensaje": "No fue posible encontrar la sucursal solicitada"})
	return uuid.Nil, false
}

func (h *Handler) Cajas(c *gin.Context) {
	a, ok := h.acceso(c, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	if _, ok = enSucursal(c, &a, c.Query("sucursal_id")); !ok {
		return
	}
	cajas, personas, err := h.service.Cajas(a)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": cajas, "personas": personas})
}

func (h *Handler) Crear(c *gin.Context) {
	a, ok := h.acceso(c, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	var input cajaapp.GuardarInput
	if !leer(c, &input) {
		return
	}
	sucursalID, ok := sucursalRequerida(c, &a, input.SucursalID)
	if !ok {
		return
	}
	item, err := h.service.Crear(a, sucursalID, input)
	responder(c, http.StatusCreated, item, err)
}

func (h *Handler) Actualizar(c *gin.Context) {
	a, ok := h.acceso(c, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	cajaID, ok := id(c, "cajaId")
	if !ok {
		return
	}
	var input cajaapp.GuardarInput
	if !leer(c, &input) {
		return
	}
	item, err := h.service.Actualizar(a, cajaID, input)
	responder(c, http.StatusOK, item, err)
}

// Abiertas la usan el cobro y la pantalla de caja.
func (h *Handler) Abiertas(c *gin.Context) {
	a, ok := h.acceso(c, negociodomain.PermisoVentaRegistrar, negociodomain.PermisoCajaContar, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	if _, ok = enSucursal(c, &a, c.Query("sucursal_id")); !ok {
		return
	}
	sesiones, err := h.service.Abiertas(a)
	if err != nil {
		responderError(c, err)
		return
	}
	items := make([]any, 0, len(sesiones))
	for _, sesion := range sesiones {
		items = append(items, presentar(a, sesion))
	}
	respuesta := gin.H{"items": items}
	if a.Administra {
		sinCaja, err := h.service.SinCaja(a)
		if err != nil {
			responderError(c, err)
			return
		}
		respuesta["sin_caja"] = sinCaja
	}
	c.JSON(http.StatusOK, respuesta)
}

func (h *Handler) Abrir(c *gin.Context) {
	a, ok := h.acceso(c, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	var input struct {
		SucursalID string           `json:"sucursal_id"`
		CajaID     *uuid.UUID       `json:"caja_id"`
		Fondo      *domain.Centavos `json:"fondo"`
	}
	if !leer(c, &input) {
		return
	}
	sucursalID, ok := sucursalRequerida(c, &a, input.SucursalID)
	if !ok {
		return
	}
	sesion, err := h.service.Abrir(a, sucursalID, input.CajaID, input.Fondo)
	responder(c, http.StatusCreated, sesion, err)
}

func (h *Handler) Mover(c *gin.Context) {
	a, sesionID, ok := h.sesion(c, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	var input struct {
		Tipo    string           `json:"tipo"`
		Importe *domain.Centavos `json:"importe"`
		Motivo  string           `json:"motivo"`
	}
	if !leer(c, &input) {
		return
	}
	sesion, err := h.service.Mover(a, sesionID, input.Tipo, input.Importe, input.Motivo)
	responder(c, http.StatusCreated, sesion, err)
}

func (h *Handler) AbrirCajon(c *gin.Context) {
	a, sesionID, ok := h.sesion(c, negociodomain.PermisoCajaContar, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	var input struct {
		Motivo string `json:"motivo"`
	}
	if !leer(c, &input) {
		return
	}
	if err := h.service.AbrirCajon(a, sesionID, input.Motivo); err != nil {
		responderError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handler) Cerrar(c *gin.Context) {
	a, sesionID, ok := h.sesion(c, negociodomain.PermisoCajaContar, negociodomain.PermisoCajaAdministrar)
	if !ok {
		return
	}
	var input struct {
		Contado *domain.Centavos `json:"contado"`
		Nota    string           `json:"nota"`
	}
	if !leer(c, &input) {
		return
	}
	sesion, err := h.service.Cerrar(a, sesionID, input.Contado, input.Nota)
	responder(c, http.StatusOK, presentar(a, sesion), err)
}

func (h *Handler) Cortes(c *gin.Context) {
	a, ok := h.accesoCortes(c)
	if !ok {
		return
	}
	cortes, err := h.service.Cortes(a, transport.PeriodoDe(c))
	responder(c, http.StatusOK, gin.H{"items": cortes}, err)
}

func (h *Handler) ExportarCortes(c *gin.Context) {
	a, ok := h.accesoCortes(c)
	if !ok {
		return
	}
	archivo, err := h.service.ExportarCortes(a, transport.PeriodoDe(c))
	if err != nil {
		responderError(c, err)
		return
	}
	transport.ResponderExcel(c, "cortes-de-caja", archivo)
}

func (h *Handler) accesoCortes(c *gin.Context) (cajaapp.Acceso, bool) {
	a, ok := h.acceso(c, negociodomain.PermisoCajaAdministrar)
	if ok {
		_, ok = enSucursal(c, &a, c.Query("sucursal_id"))
	}
	return a, ok
}

func (h *Handler) sesion(c *gin.Context, permisos ...string) (cajaapp.Acceso, uuid.UUID, bool) {
	a, ok := h.acceso(c, permisos...)
	if !ok {
		return a, uuid.Nil, false
	}
	sesionID, ok := id(c, "sesionId")
	return a, sesionID, ok
}

func sucursalRequerida(c *gin.Context, a *cajaapp.Acceso, texto string) (uuid.UUID, bool) {
	if texto == "" {
		texto = "-"
	}
	return enSucursal(c, a, texto)
}

func leer(c *gin.Context, destino any) bool {
	if err := c.ShouldBindJSON(destino); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "DATOS_INVALIDOS", "mensaje": "Revisa los datos capturados"})
		return false
	}
	return true
}

func responder(c *gin.Context, estado int, cuerpo any, err error) {
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(estado, cuerpo)
}

func responderError(c *gin.Context, err error) {
	estado, codigo := http.StatusInternalServerError, "ERROR_INTERNO"
	for buscado, respuesta := range map[error]struct {
		estado int
		codigo string
	}{
		cajaapp.ErrCajaNoEncontrada:   {http.StatusNotFound, "CAJA_NO_ENCONTRADA"},
		cajaapp.ErrSesionNoEncontrada: {http.StatusNotFound, "CAJA_NO_ENCONTRADA"},
		cajaapp.ErrCajaAbierta:        {http.StatusConflict, "CAJA_ABIERTA"},
		cajaapp.ErrDesactivarAbierta:  {http.StatusConflict, "CAJA_ABIERTA"},
		cajaapp.ErrCajaCerrada:        {http.StatusConflict, "CAJA_CERRADA"},
		cajaapp.ErrCajaInactiva:       {http.StatusConflict, "CAJA_INACTIVA"},
		cajaapp.ErrNombreRepetido:     {http.StatusConflict, "NOMBRE_REPETIDO"},
		cajaapp.ErrRetiroExcede:       {http.StatusConflict, "RETIRO_EXCEDE"},
		cajaapp.ErrElegirCaja:         {http.StatusBadRequest, "ELEGIR_CAJA"},
		cajaapp.ErrNombreInvalido:     {http.StatusBadRequest, "DATOS_INVALIDOS"},
		cajaapp.ErrPersonaInvalida:    {http.StatusBadRequest, "DATOS_INVALIDOS"},
		cajaapp.ErrImporteInvalido:    {http.StatusBadRequest, "DATOS_INVALIDOS"},
		cajaapp.ErrMotivoRequerido:    {http.StatusBadRequest, "DATOS_INVALIDOS"},
		cajaapp.ErrNotaLarga:          {http.StatusBadRequest, "DATOS_INVALIDOS"},
		cajaapp.ErrMovimientoInvalido: {http.StatusBadRequest, "DATOS_INVALIDOS"},
		domain.ErrPeriodoInvalido:     {http.StatusBadRequest, "PERIODO_INVALIDO"},
	} {
		if errors.Is(err, buscado) {
			estado, codigo = respuesta.estado, respuesta.codigo
		}
	}
	mensaje := err.Error()
	if estado == http.StatusInternalServerError {
		mensaje = "No fue posible completar la operación de caja"
	}
	c.JSON(estado, gin.H{"codigo": codigo, "mensaje": mensaje})
}

func id(c *gin.Context, clave string) (uuid.UUID, bool) {
	valor, err := uuid.Parse(c.Param(clave))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "El identificador no es válido"})
		return uuid.Nil, false
	}
	return valor, true
}
