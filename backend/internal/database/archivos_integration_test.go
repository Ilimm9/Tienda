package database

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"tienda/backend/internal/application"
	archivoapp "tienda/backend/internal/application/archivo"
	compraapp "tienda/backend/internal/application/compra"
	cuentaapp "tienda/backend/internal/application/cuenta"
	imagenapp "tienda/backend/internal/application/imagen"
	negocioapp "tienda/backend/internal/application/negocio"
	plataformaapp "tienda/backend/internal/application/plataforma"
	"tienda/backend/internal/domain"
	archivodomain "tienda/backend/internal/domain/archivo"
	compradomain "tienda/backend/internal/domain/compra"
	cuentadomain "tienda/backend/internal/domain/cuenta"
	imagendomain "tienda/backend/internal/domain/imagen"
	negociodomain "tienda/backend/internal/domain/negocio"
	plataformadomain "tienda/backend/internal/domain/plataforma"
	"tienda/backend/internal/infrastructure"
	archivoinfra "tienda/backend/internal/infrastructure/archivo"
	imageninfra "tienda/backend/internal/infrastructure/imagen"
	negocioinfra "tienda/backend/internal/infrastructure/negocio"
	plataformainfra "tienda/backend/internal/infrastructure/plataforma"
	transporthttp "tienda/backend/internal/interfaces/http"
	comprahttp "tienda/backend/internal/interfaces/http/compra"
	imagenhttp "tienda/backend/internal/interfaces/http/imagen"
	plataformahttp "tienda/backend/internal/interfaces/http/plataforma"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// almacenMemoria imita R2 y puede caerse cuando la prueba lo pide.
type almacenMemoria struct {
	mu      sync.Mutex
	objetos map[string][]byte
	caido   bool
}

var errCaido = errors.New("almacén caído")

func llave(d archivoapp.Deposito, clave string) string { return fmt.Sprintf("%d/%s", d, clave) }
func (a *almacenMemoria) FirmarSubida(_ context.Context, clave, _ string, _ int64, _ time.Duration) (string, error) {
	return "memoria://" + clave, nil
}
func (a *almacenMemoria) FirmarLectura(_ context.Context, clave, _ string, _ time.Duration) (string, error) {
	return "https://r2.prueba/" + clave + "?firma=1", nil
}
func (a *almacenMemoria) Leer(_ context.Context, d archivoapp.Deposito, clave string, maximo int64) ([]byte, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.caido {
		return nil, errCaido
	}
	datos, existe := a.objetos[llave(d, clave)]
	if !existe {
		return nil, archivoapp.ErrObjetoNoExiste
	}
	if int64(len(datos)) > maximo {
		return nil, archivoapp.ErrObjetoGrande
	}
	return datos, nil
}
func (a *almacenMemoria) Guardar(_ context.Context, d archivoapp.Deposito, clave, _ string, datos []byte) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.caido {
		return errCaido
	}
	a.objetos[llave(d, clave)] = datos
	return nil
}
func (a *almacenMemoria) Borrar(_ context.Context, d archivoapp.Deposito, clave string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.caido {
		return errCaido
	}
	delete(a.objetos, llave(d, clave))
	return nil
}
func (a *almacenMemoria) subir(url string, datos []byte) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.objetos[llave(archivoapp.Privado, strings.TrimPrefix(url, "memoria://"))] = datos
}
func (a *almacenMemoria) total(d archivoapp.Deposito, prefijo string) int {
	a.mu.Lock()
	defer a.mu.Unlock()
	total := 0
	for clave := range a.objetos {
		if strings.HasPrefix(clave, llave(d, prefijo)) {
			total++
		}
	}
	return total
}

type archivosFixture struct {
	*comprasFixture
	almacen  *almacenMemoria
	archivos *archivoapp.Service
	catalogo *imagenapp.CatalogoService
	fotos    *imagenapp.ProductoService
	products *application.ProductService
}

type sinConsulta struct{}

func (sinConsulta) LookupProduct(string) (domain.ProductLookup, error) {
	return domain.ProductLookup{}, application.ErrProductNotFound
}

func nuevoArchivosFixture(t *testing.T) *archivosFixture {
	t.Helper()
	f := &archivosFixture{comprasFixture: nuevoComprasFixture(t), almacen: &almacenMemoria{objetos: map[string][]byte{}}}
	f.archivos = archivoapp.NewService(archivoinfra.NewRepository(f.db), archivoapp.Config{Almacen: f.almacen, URLPublica: "http://imagenes.prueba"})
	productos := infrastructure.NewProductRepository(f.db)
	f.catalogo = imagenapp.NewCatalogoService(imageninfra.NewRepository(f.db), f.archivos, plataformainfra.NewRepository(f.db))
	f.fotos = imagenapp.NewProductoService(f.catalogo, f.archivos, productos)
	f.products = application.NewProductService(productos, sinConsulta{}).ConImagenes(f.fotos, productos)
	return f
}

func jpegDe(t *testing.T, lado int, tono uint8) []byte {
	t.Helper()
	img := image.NewGray(image.Rect(0, 0, lado, lado))
	for i := range img.Pix {
		img.Pix[i] = color.Gray{Y: tono}.Y
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// subirTicket recorre firma, subida y confirmación.
func (f *archivosFixture) subirTicket(t *testing.T, comprobantes *compraapp.ComprobanteService, usuarioID uuid.UUID, tipo string, datos []byte) (uuid.UUID, error) {
	t.Helper()
	firmas, err := comprobantes.Firmar(context.Background(), f.negocio.ID, usuarioID, []archivoapp.Anuncio{{Tipo: tipo, Tamano: int64(len(datos))}})
	if err != nil {
		t.Fatal(err)
	}
	f.almacen.subir(firmas[0].URL, datos)
	return firmas[0].GrupoID, comprobantes.Confirmar(context.Background(), f.negocio.ID, usuarioID, firmas[0].GrupoID)
}

// comprasHTTP monta las rutas con la sesión de una persona y el control de sucursales real.
func (f *archivosFixture) comprasHTTP(usuarioID uuid.UUID, comprobantes *compraapp.ComprobanteService) http.Handler {
	gin.SetMode(gin.TestMode)
	handler := comprahttp.NewHandler(compraapp.NewService(f.compras), negocioapp.NewContextoService(negocioinfra.NewContextoRepository(f.db))).ConComprobantes(comprobantes)
	router := gin.New()
	router.Use(transporthttp.RequireAuth(transporthttp.SessionAuthenticatorFunc(func(string) (cuentaapp.AuthenticatedSession, error) {
		return cuentaapp.AuthenticatedSession{UserID: usuarioID}, nil
	}), "session"))
	negocio := router.Group("/negocios/:negocioId")
	negocio.POST("/compras", handler.Create)
	negocio.GET("/compras/:compraId", handler.Get)
	negocio.GET("/compras/:compraId/comprobantes/:archivoId", handler.VerComprobante)
	negocio.PUT("/compras/:compraId/comprobantes/:archivoId", handler.AgregarComprobante)
	negocio.DELETE("/compras/:compraId/comprobantes/:archivoId", handler.QuitarComprobante)
	return router
}

func pedir(t *testing.T, router http.Handler, metodo, ruta string, cuerpo any) *httptest.ResponseRecorder {
	t.Helper()
	datos, _ := json.Marshal(cuerpo)
	peticion := httptest.NewRequest(metodo, ruta, bytes.NewReader(datos))
	peticion.Header.Set("Content-Type", "application/json")
	peticion.AddCookie(&http.Cookie{Name: "session", Value: "token"})
	respuesta := httptest.NewRecorder()
	router.ServeHTTP(respuesta, peticion)
	return respuesta
}

func (f *archivosFixture) propietario(t *testing.T, negocio negociodomain.Negocio, usuario uuid.UUID) {
	t.Helper()
	if err := f.db.Create(&negociodomain.MembresiaNegocio{ID: uuid.New(), UsuarioID: usuario, NegocioID: negocio.ID, TipoMiembro: "propietario", Estado: "activo"}).Error; err != nil {
		t.Fatal(err)
	}
}

func TestComprobantesDeCompra(t *testing.T) {
	f := nuevoArchivosFixture(t)
	ctx := context.Background()
	f.propietario(t, f.negocio, f.usuario.ID)
	comprobantes := compraapp.NewComprobanteService(f.compras, f.archivos)
	router := f.comprasHTTP(f.usuario.ID, comprobantes)
	base := "/negocios/" + f.negocio.ID.String() + "/compras"

	// Un archivo disfrazado no pasa y no deja nada definitivo.
	if _, err := f.subirTicket(t, comprobantes, f.usuario.ID, archivodomain.TipoJPEG, []byte("<html><script>alert(1)</script></html>")); !archivoapp.EsRechazo(err) {
		t.Fatalf("HTML disfrazado: %v", err)
	}
	if f.almacen.total(archivoapp.Privado, "negocios/") != 0 {
		t.Fatal("el archivo rechazado llegó a su lugar definitivo")
	}

	foto, err := f.subirTicket(t, comprobantes, f.usuario.ID, archivodomain.TipoJPEG, jpegDe(t, 200, 10))
	if err != nil {
		t.Fatal(err)
	}
	// Repetir la confirmación no falla ni duplica.
	if err := comprobantes.Confirmar(ctx, f.negocio.ID, f.usuario.ID, foto); err != nil || f.almacen.total(archivoapp.Privado, "negocios/") != 1 {
		t.Fatalf("confirmación repetida: %v", err)
	}
	entrada := f.entrada(f.renglon("Arroz", 100, tasa(0), tasa(0)))
	entrada.TipoDocumento, entrada.FolioDocumento = "TICKET", "CON-FOTO"
	entrada.Comprobantes = []string{foto.String()}
	respuesta := pedir(t, router, http.MethodPost, base, entrada)
	var creada struct {
		ID       uuid.UUID `json:"id"`
		SinSubir bool      `json:"comprobantes_sin_guardar"`
	}
	if err := json.Unmarshal(respuesta.Body.Bytes(), &creada); err != nil || respuesta.Code != http.StatusCreated || creada.SinSubir {
		t.Fatalf("compra con comprobante: %d %s", respuesta.Code, respuesta.Body)
	}
	ruta := base + "/" + creada.ID.String() + "/comprobantes/" + foto.String()
	if r := pedir(t, router, http.MethodGet, ruta, nil); r.Code != http.StatusFound || !strings.HasPrefix(r.Header().Get("Location"), "https://r2.prueba/negocios/"+f.negocio.ID.String()) || r.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("ver comprobante: %d %s", r.Code, r.Header().Get("Location"))
	}
	lista, err := f.compras.List(f.negocio.ID, f.sucursal.ID)
	if err != nil || len(lista) != 1 || lista[0].Comprobantes != 1 {
		t.Fatalf("la lista no señala el comprobante: %+v %v", lista, err)
	}

	// Repetir la unión, por una respuesta perdida, ni falla ni duplica.
	if r := pedir(t, router, http.MethodPut, ruta, nil); r.Code != http.StatusOK {
		t.Fatalf("unión repetida: %d %s", r.Code, r.Body)
	}
	if lista, err = f.compras.List(f.negocio.ID, f.sucursal.ID); err != nil || lista[0].Comprobantes != 1 {
		t.Fatalf("la repetición duplicó: %+v %v", lista, err)
	}

	t.Run("otro negocio no lo abre", func(t *testing.T) {
		otro := negociodomain.Negocio{ID: uuid.New(), Slug: "otro", NombreComercial: "Otro", Nombre: "Otro", CodigoMoneda: "MXN", ZonaHoraria: "America/Mexico_City", Estado: "activo"}
		ajeno := cuentadomain.Usuario{ID: uuid.New(), Correo: "ajeno@example.com", HashContrasena: "no-usada", Estado: "activo"}
		for _, item := range []any{&otro, &ajeno, &negociodomain.Sucursal{ID: uuid.New(), NegocioID: otro.ID, Codigo: "SUC-001", Nombre: "Otra", EsPrincipal: true, Activo: true}} {
			if err := f.db.Create(item).Error; err != nil {
				t.Fatal(err)
			}
		}
		f.propietario(t, otro, ajeno.ID)
		rutas := f.comprasHTTP(ajeno.ID, comprobantes)
		// Conoce los identificadores: ni por el negocio dueño ni por el suyo.
		for _, negocio := range []uuid.UUID{f.negocio.ID, otro.ID} {
			ajena := "/negocios/" + negocio.String() + "/compras/" + creada.ID.String() + "/comprobantes/" + foto.String()
			for _, metodo := range []string{http.MethodGet, http.MethodPut, http.MethodDelete} {
				if r := pedir(t, rutas, metodo, ajena, nil); r.Code != http.StatusNotFound || r.Header().Get("Location") != "" {
					t.Fatalf("%s desde otro negocio: %d", metodo, r.Code)
				}
			}
		}
		// Tampoco puede adjuntar el archivo ajeno a una compra suya ni usarlo por su cuenta.
		if err := comprobantes.Adjuntar(ctx, otro.ID, ajeno.ID, uuid.New(), []uuid.UUID{foto}); !errors.Is(err, archivoapp.ErrNoEncontrado) {
			t.Fatalf("adjuntar archivo ajeno: %v", err)
		}
	})

	t.Run("sin acceso a la sucursal no lo abre", func(t *testing.T) {
		empleado := cuentadomain.Usuario{ID: uuid.New(), Correo: "norte@example.com", HashContrasena: "no-usada", Estado: "activo"}
		norte := negociodomain.Sucursal{ID: uuid.New(), NegocioID: f.negocio.ID, Codigo: "SUC-002", Nombre: "Norte", Activo: true}
		membresia := negociodomain.MembresiaNegocio{ID: uuid.New(), UsuarioID: empleado.ID, NegocioID: f.negocio.ID, TipoMiembro: "empleado", Estado: "activo"}
		for _, item := range []any{&empleado, &norte, &membresia} {
			if err := f.db.Create(item).Error; err != nil {
				t.Fatal(err)
			}
		}
		if r := pedir(t, f.comprasHTTP(empleado.ID, comprobantes), http.MethodGet, ruta, nil); r.Code != http.StatusNotFound || r.Header().Get("Location") != "" {
			t.Fatalf("empleado sin la sucursal: %d", r.Code)
		}
	})

	t.Run("máximo cinco, quitar y su historial", func(t *testing.T) {
		for i := range 4 {
			pdf := []byte(fmt.Sprintf("%%PDF-1.7\nhoja %d\n%%%%EOF", i))
			id, err := f.subirTicket(t, comprobantes, f.usuario.ID, archivodomain.TipoPDF, pdf)
			if err != nil {
				t.Fatal(err)
			}
			if err := comprobantes.Adjuntar(ctx, f.negocio.ID, f.usuario.ID, creada.ID, []uuid.UUID{id}); err != nil {
				t.Fatal(err)
			}
		}
		sexto, err := f.subirTicket(t, comprobantes, f.usuario.ID, archivodomain.TipoJPEG, jpegDe(t, 90, 77))
		if err != nil {
			t.Fatal(err)
		}
		if err := comprobantes.Adjuntar(ctx, f.negocio.ID, f.usuario.ID, creada.ID, []uuid.UUID{sexto}); !errors.Is(err, compradomain.ErrDemasiadosComprobantes) {
			t.Fatalf("sexto comprobante: %v", err)
		}
		if r := pedir(t, router, http.MethodDelete, ruta, nil); r.Code != http.StatusNoContent {
			t.Fatalf("quitar: %d %s", r.Code, r.Body)
		}
		if r := pedir(t, router, http.MethodGet, ruta, nil); r.Code != http.StatusNotFound {
			t.Fatalf("un comprobante quitado sigue visible: %d", r.Code)
		}
		// El rechazado por exceso quedó libre y ahora sí entra.
		if err := comprobantes.Adjuntar(ctx, f.negocio.ID, f.usuario.ID, creada.ID, []uuid.UUID{sexto}); err != nil {
			t.Fatal(err)
		}
		// Un archivo solo pertenece a una compra.
		if err := comprobantes.Adjuntar(ctx, f.negocio.ID, f.usuario.ID, creada.ID, []uuid.UUID{sexto}); !errors.Is(err, archivoapp.ErrNoEncontrado) {
			t.Fatalf("adjuntar dos veces: %v", err)
		}
		var agregados, quitados int64
		f.db.Model(&compradomain.CompraProveedorEvento{}).Where("compra_id = ? AND tipo = ?", creada.ID, compradomain.EventoComprobanteAgregado).Count(&agregados)
		f.db.Model(&compradomain.CompraProveedorEvento{}).Where("compra_id = ? AND tipo = ?", creada.ID, compradomain.EventoComprobanteQuitado).Count(&quitados)
		if agregados != 6 || quitados != 1 {
			t.Fatalf("historial: %d agregados, %d quitados", agregados, quitados)
		}
	})

	t.Run("con R2 caído la compra se guarda", func(t *testing.T) {
		firmas, err := comprobantes.Firmar(ctx, f.negocio.ID, f.usuario.ID, []archivoapp.Anuncio{{Tipo: archivodomain.TipoJPEG, Tamano: 100}})
		if err != nil {
			t.Fatal(err)
		}
		f.almacen.caido = true
		defer func() { f.almacen.caido = false }()
		if err := comprobantes.Confirmar(ctx, f.negocio.ID, f.usuario.ID, firmas[0].GrupoID); !errors.Is(err, archivoapp.ErrNoDisponible) {
			t.Fatalf("confirmar con R2 caído: %v", err)
		}
		for i, ids := range [][]string{{firmas[0].GrupoID.String()}, {"no-es-un-id"}, nil} {
			entrada := f.entrada(f.renglon("Leche", 100, tasa(0), tasa(0)))
			entrada.TipoDocumento, entrada.FolioDocumento, entrada.Comprobantes = "TICKET", fmt.Sprintf("SIN-R2-%d", i), ids
			respuesta := pedir(t, router, http.MethodPost, base, entrada)
			if respuesta.Code != http.StatusCreated || strings.Contains(respuesta.Body.String(), `"comprobantes_sin_guardar":true`) != (ids != nil) {
				t.Fatalf("compra %d: %d %s", i, respuesta.Code, respuesta.Body)
			}
		}
	})

	t.Run("limpieza", func(t *testing.T) {
		if _, err := comprobantes.Firmar(ctx, f.negocio.ID, f.usuario.ID, []archivoapp.Anuncio{{Tipo: archivodomain.TipoJPEG, Tamano: 100}}); err != nil {
			t.Fatal(err)
		}
		huerfano, err := f.subirTicket(t, comprobantes, f.usuario.ID, archivodomain.TipoJPEG, jpegDe(t, 60, 200))
		if err != nil {
			t.Fatal(err)
		}
		antes := f.almacen.total(archivoapp.Privado, "negocios/")
		if err := f.archivos.Limpiar(ctx); err != nil {
			t.Fatal(err)
		}
		if f.almacen.total(archivoapp.Privado, "negocios/") != antes {
			t.Fatal("la limpieza borró algo reciente")
		}
		// Pasan 32 días: se van el pendiente, el que nadie usó y el quitado; los ligados a la compra se quedan.
		f.db.Exec(`UPDATE archivos SET creado_en = creado_en - interval '32 days', retirado_en = retirado_en - interval '32 days'`)
		f.almacen.caido = true
		if err := f.archivos.Limpiar(ctx); err == nil {
			t.Fatal("la limpieza debía avisar que quedaron archivos")
		}
		f.almacen.caido = false
		if err := f.archivos.Limpiar(ctx); err != nil {
			t.Fatal(err)
		}
		if despues := f.almacen.total(archivoapp.Privado, "negocios/"); despues != antes-2 || f.almacen.total(archivoapp.Privado, "temporal/") > 1 {
			t.Fatalf("limpieza: %d de %d, temporales %d", despues, antes, f.almacen.total(archivoapp.Privado, "temporal/"))
		}
		vista, err := f.compras.View(f.negocio.ID, creada.ID)
		if err != nil || len(vista.Comprobantes) != 5 {
			t.Fatalf("la compra perdió comprobantes: %d %v", len(vista.Comprobantes), err)
		}
		for _, comprobante := range vista.Comprobantes {
			if comprobante.ArchivoID == huerfano {
				t.Fatal("un archivo sin usar aparece en la compra")
			}
			if _, err := comprobantes.Enlace(ctx, f.negocio.ID, creada.ID, comprobante.ArchivoID); err != nil {
				t.Fatalf("comprobante vigente sin archivo: %v", err)
			}
		}
	})
}

func TestSinR2LaAplicacionSigue(t *testing.T) {
	f := nuevoArchivosFixture(t)
	f.propietario(t, f.negocio, f.usuario.ID)
	apagado := archivoapp.NewService(archivoinfra.NewRepository(f.db), archivoapp.Config{})
	if apagado.Disponible(archivodomain.ClaseTicket) || apagado.Disponible(archivodomain.ClaseProducto) {
		t.Fatal("la carga debía quedar desactivada")
	}
	soloTickets := archivoapp.NewService(archivoinfra.NewRepository(f.db), archivoapp.Config{Almacen: f.almacen})
	if !soloTickets.Disponible(archivodomain.ClaseTicket) || soloTickets.Disponible(archivodomain.ClaseCatalogo) {
		t.Fatal("sin bucket público solo deben funcionar los tickets")
	}
	if err := apagado.Limpiar(context.Background()); err != nil {
		t.Fatal(err)
	}
	comprobantes := compraapp.NewComprobanteService(f.compras, apagado)
	if _, err := comprobantes.Firmar(context.Background(), f.negocio.ID, f.usuario.ID, []archivoapp.Anuncio{{Tipo: archivodomain.TipoJPEG, Tamano: 1}}); !errors.Is(err, archivoapp.ErrNoDisponible) {
		t.Fatalf("firmar sin R2: %v", err)
	}
	entrada := f.entrada(f.renglon("Arroz", 100, tasa(0), tasa(0)))
	entrada.TipoDocumento, entrada.FolioDocumento = "TICKET", "SIN-R2"
	if r := pedir(t, f.comprasHTTP(f.usuario.ID, comprobantes), http.MethodPost, "/negocios/"+f.negocio.ID.String()+"/compras", entrada); r.Code != http.StatusCreated {
		t.Fatalf("compra sin R2: %d %s", r.Code, r.Body)
	}
}

const carpetaCatalogo = "../../../thrs/img-ia/generadas/catalogo-stockion"

type piezaCatalogo struct {
	Nombre, Descripcion, Seccion string
	Codigos                      []string
	Contenido                    *float64
	Unidad, Envase               *string
	Retornable, Aprobada         bool
	Archivos                     map[string]string
	contenido                    map[string][]byte
}

func leerCatalogo(t *testing.T) []piezaCatalogo {
	t.Helper()
	datos, err := os.ReadFile(filepath.Join(carpetaCatalogo, "catalogo.json"))
	if err != nil {
		t.Skip("el catálogo de imágenes no está en esta copia del repositorio")
	}
	var piezas []piezaCatalogo
	if err := json.Unmarshal(datos, &piezas); err != nil {
		t.Fatal(err)
	}
	// Se lee todo una vez: el catálogo real puede crecer o renombrarse mientras corre la prueba.
	completas := []piezaCatalogo{}
	for _, pieza := range piezas {
		if pieza.leer() {
			completas = append(completas, pieza)
		}
	}
	return completas
}

func (p *piezaCatalogo) leer() bool {
	p.contenido = map[string][]byte{}
	for _, sufijo := range []string{"512", "128", "44"} {
		datos, err := os.ReadFile(filepath.Join(carpetaCatalogo, p.Archivos[sufijo]))
		if p.Archivos[sufijo] == "" || err != nil {
			return false
		}
		p.contenido[sufijo] = datos
	}
	return true
}

func (p piezaCatalogo) preparar(t *testing.T) (imagenapp.Preparar, map[int][]byte) {
	t.Helper()
	item := imagenapp.Preparar{Datos: imagenapp.Datos{Nombre: p.Nombre, Descripcion: p.Descripcion, Codigos: slices.Clone(p.Codigos), Contenido: p.Contenido, Unidad: p.Unidad,
		Envase: p.Envase, Retornable: p.Retornable, Aprobada: p.Aprobada, Ruta: []string{p.Seccion}}}
	contenido := map[int][]byte{}
	for sufijo, medida := range map[string]int{"512": 512, "128": 128, "44": 88} {
		datos := p.contenido[sufijo]
		contenido[medida] = datos
		item.Archivos = append(item.Archivos, imagenapp.AnuncioImagen{Anuncio: archivoapp.Anuncio{Tipo: archivodomain.TipoWebP, Tamano: int64(len(datos)), Medida: medida}, Huella: huella(datos)})
	}
	return item, contenido
}

// cargar sube las piezas por lotes; `falla` decide qué subidas se pierden.
func (f *archivosFixture) cargar(t *testing.T, usuarioID uuid.UUID, piezas []piezaCatalogo, falla func(nombre string) bool) map[string]int {
	t.Helper()
	ctx := context.Background()
	resultados := map[string]int{}
	for lote := range slices.Chunk(piezas, 16) {
		items, contenidos := []imagenapp.Preparar{}, map[string]map[int][]byte{}
		datos := map[string]imagenapp.Datos{}
		for _, pieza := range lote {
			item, contenido := pieza.preparar(t)
			items, contenidos[pieza.Nombre], datos[pieza.Nombre] = append(items, item), contenido, item.Datos
		}
		preparadas, err := f.catalogo.PrepararLote(ctx, usuarioID, items)
		if err != nil {
			t.Fatal(err)
		}
		for _, preparada := range preparadas {
			if preparada.Resultado != imagenapp.ResultadoSubir {
				resultados[preparada.Resultado]++
				continue
			}
			for i, firma := range preparada.Firmas {
				if i == 1 && falla(preparada.Nombre) {
					continue
				}
				f.almacen.subir(firma.URL, contenidos[preparada.Nombre][firma.Medida])
			}
			confirmada, err := f.catalogo.Confirmar(ctx, usuarioID, *preparada.GrupoID, nil, datos[preparada.Nombre])
			if err != nil {
				if !errors.Is(err, archivoapp.ErrNoRecibido) {
					t.Fatalf("%s: %v", preparada.Nombre, err)
				}
				resultados["FALLO"]++
				continue
			}
			resultados[confirmada.Resultado]++
		}
	}
	return resultados
}

func TestCatalogoDeImagenes(t *testing.T) {
	piezas := leerCatalogo(t)
	t.Logf("%d imágenes, %d archivos", len(piezas), len(piezas)*3)
	f := nuevoArchivosFixture(t)
	ctx := context.Background()
	admin := f.usuario.ID
	nunca := func(string) bool { return false }

	// Primera carga con fallas provocadas en 1 de cada 10, segunda completa y tercera sin cambios.
	numero := 0
	primera := f.cargar(t, admin, piezas, func(string) bool { numero++; return numero%10 == 0 })
	if primera["FALLO"] == 0 || primera[imagenapp.ResultadoNueva]+primera["FALLO"] != len(piezas) {
		t.Fatalf("primera carga: %v", primera)
	}
	segunda := f.cargar(t, admin, piezas, nunca)
	if segunda[imagenapp.ResultadoNueva] != primera["FALLO"] || segunda[imagenapp.ResultadoIgual] != primera[imagenapp.ResultadoNueva] {
		t.Fatalf("segunda carga: %v tras %v", segunda, primera)
	}
	if tercera := f.cargar(t, admin, piezas, nunca); tercera[imagenapp.ResultadoIgual] != len(piezas) {
		t.Fatalf("tercera carga: %v", tercera)
	}
	if total := f.almacen.total(archivoapp.Publico, "catalogo/"); total != len(piezas)*3 {
		t.Fatalf("objetos públicos: %d de %d", total, len(piezas)*3)
	}
	carpetas, err := f.catalogo.Carpetas(ctx, false)
	secciones := map[string]bool{}
	for _, pieza := range piezas {
		secciones[pieza.Seccion] = true
	}
	if err != nil || len(carpetas) != len(secciones) {
		t.Fatalf("carpetas: %+v %v", carpetas, err)
	}
	pagina, err := f.catalogo.Listar(ctx, imagenapp.Filtro{Subcarpetas: true})
	if err != nil || pagina.Total != int64(len(piezas)) {
		t.Fatalf("total: %d %v", pagina.Total, err)
	}

	// Cambia un dibujo: versión nueva en el mismo registro.
	cambiada := piezas[0]
	otra := piezas[1]
	cambiada.contenido = otra.contenido
	if r := f.cargar(t, admin, []piezaCatalogo{cambiada}, nunca); r[imagenapp.ResultadoRepetida] != 1 {
		t.Fatalf("mismo dibujo con otro nombre: %v", r)
	}

	conCodigo := piezas[slices.IndexFunc(piezas, func(p piezaCatalogo) bool { return len(p.Codigos) > 0 })]
	codigo := conCodigo.Codigos[0]
	encontrada, err := f.catalogo.Listar(ctx, imagenapp.Filtro{Texto: codigo})
	if err != nil || encontrada.Total != 1 {
		t.Fatalf("búsqueda por código: %+v %v", encontrada, err)
	}
	imagen := encontrada.Items[0]

	// Por revisar: ningún negocio la ve, la recibe como sugerencia ni puede elegirla.
	publicadas, _ := f.catalogo.ListarPublicadas(ctx, imagenapp.Filtro{Estado: imagendomain.EstadoPorRevisar})
	sugerida, _ := f.fotos.PorCodigo(ctx, codigo)
	_, errElegir := f.fotos.Resolver(ctx, f.negocio.ID, domain.ImagenElegida{Origen: domain.ImagenCatalogo, ID: imagen.ID})
	if publicadas.Total != 0 || sugerida != nil || !errors.Is(errElegir, domain.ErrImagenNoDisponible) {
		t.Fatalf("una imagen por revisar llegó a los negocios: %d %v %v", publicadas.Total, sugerida, errElegir)
	}
	ids := []uuid.UUID{}
	f.db.Model(&imagendomain.Imagen{}).Pluck("id", &ids)
	for lote := range slices.Chunk(ids, 200) {
		if total, err := f.catalogo.CambiarEstado(ctx, admin, lote, imagendomain.EstadoPublicada); err != nil || total != int64(len(lote)) {
			t.Fatalf("publicar: %d %v", total, err)
		}
	}
	if sugerida, err = f.fotos.PorCodigo(ctx, codigo); err != nil || sugerida == nil || sugerida.ID != imagen.ID || !strings.HasSuffix(sugerida.URL, "-512.webp") || !strings.HasSuffix(sugerida.MiniaturaURL, "-88.webp") {
		t.Fatalf("sugerencia: %+v %v", sugerida, err)
	}
	// La consulta externa no lo conoce, pero el catálogo sí.
	if lookup, err := f.products.LookupProduct(codigo); err != nil || lookup.ImagenCatalogo == nil || lookup.ImagenURL != nil || lookup.Nombre == nil {
		t.Fatalf("consulta por código: %+v %v", lookup, err)
	}

	t.Run("productos y asignación masiva", func(t *testing.T) { probarImagenesDeProducto(t, f, imagen, codigo) })

	t.Run("carpetas y códigos", func(t *testing.T) {
		raiz, err := f.catalogo.CrearCarpeta(ctx, admin, "Prueba de carpetas", nil)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.catalogo.CrearCarpeta(ctx, admin, " prueba de carpetas ", nil); !errors.Is(err, imagendomain.ErrCarpetaRepetida) {
			t.Fatalf("carpeta repetida: %v", err)
		}
		hija, err := f.catalogo.CrearCarpeta(ctx, admin, "Refrescos fríos", &raiz.ID)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.catalogo.CambiarCarpeta(ctx, admin, raiz.ID, nil, true, &hija.ID); !errors.Is(err, imagendomain.ErrCarpetaCiclo) {
			t.Fatalf("ciclo: %v", err)
		}
		if total, err := f.catalogo.Mover(ctx, admin, []uuid.UUID{imagen.ID}, &hija.ID); err != nil || total != 1 {
			t.Fatalf("mover: %d %v", total, err)
		}
		if p, err := f.catalogo.ListarPublicadas(ctx, imagenapp.Filtro{CarpetaID: &raiz.ID}); err != nil || p.Total != 1 {
			t.Fatalf("la carpeta superior incluye lo de abajo: %d %v", p.Total, err)
		}
		if err := f.catalogo.EliminarCarpeta(ctx, admin, hija.ID); !errors.Is(err, imagendomain.ErrCarpetaConDatos) {
			t.Fatalf("eliminar con contenido: %v", err)
		}
		// Volver a cargar respeta el lugar que eligió la persona.
		f.cargar(t, admin, []piezaCatalogo{conCodigo}, nunca)
		if p, _ := f.catalogo.Listar(ctx, imagenapp.Filtro{CarpetaID: &hija.ID}); p.Total != 1 {
			t.Fatal("la segunda carga movió la imagen")
		}
		segundaImagen := ids[0]
		if segundaImagen == imagen.ID {
			segundaImagen = ids[1]
		}
		var ocupado imagendomain.ErrCodigoOcupado
		if _, err := f.catalogo.Editar(ctx, admin, segundaImagen, "Otra", []string{codigo}); !errors.As(err, &ocupado) {
			t.Fatalf("código ocupado: %v", err)
		}
		if editada, err := f.catalogo.Editar(ctx, admin, segundaImagen, "Otra", []string{"00001234", "00001234 "}); err != nil || !slices.Equal(editada.Codigos, []string{"00001234"}) {
			t.Fatalf("editar códigos: %+v %v", editada, err)
		}
		var registros int64
		f.db.Table("auditoria_plataforma").Where("usuario_id = ? AND origen = 'aplicacion'", admin).Count(&registros)
		if registros < int64(len(piezas)) {
			t.Fatalf("auditoría incompleta: %d", registros)
		}
	})
}

func (f *archivosFixture) productoID(t *testing.T, nombre string) uuid.UUID {
	t.Helper()
	var producto domain.Producto
	if err := f.db.Where("negocio_id = ? AND nombre = ?", f.negocio.ID, nombre).Take(&producto).Error; err != nil {
		t.Fatalf("producto %s: %v", nombre, err)
	}
	return producto.ID
}

func (f *archivosFixture) subirFoto(t *testing.T, usuarioID uuid.UUID, tono uint8) domain.ImagenElegida {
	t.Helper()
	anuncios, datos := []archivoapp.Anuncio{}, map[int][]byte{}
	for _, medida := range archivodomain.Medidas {
		datos[medida] = jpegDe(t, medida, tono)
		anuncios = append(anuncios, archivoapp.Anuncio{Tipo: archivodomain.TipoJPEG, Tamano: int64(len(datos[medida])), Medida: medida})
	}
	firmas, err := f.fotos.FirmarFoto(context.Background(), f.negocio.ID, usuarioID, anuncios)
	if err != nil {
		t.Fatal(err)
	}
	for _, firma := range firmas {
		f.almacen.subir(firma.URL, datos[firma.Medida])
	}
	resuelta, err := f.fotos.ConfirmarFoto(context.Background(), f.negocio.ID, usuarioID, firmas[0].GrupoID)
	if err != nil || !strings.HasSuffix(resuelta.MiniaturaURL, "-88.jpg") {
		t.Fatalf("foto propia: %+v %v", resuelta, err)
	}
	return domain.ImagenElegida{Origen: domain.ImagenPropia, ID: resuelta.ID}
}

func probarImagenesDeProducto(t *testing.T, f *archivosFixture, imagen imagenapp.ImagenVista, codigo string) {
	ctx := context.Background()
	fila := func(nombre string) domain.ProductRow {
		t.Helper()
		filas, err := f.products.ListByBusiness(f.negocio.ID, f.sucursal.ID)
		if err != nil {
			t.Fatal(err)
		}
		return filas[slices.IndexFunc(filas, func(p domain.ProductRow) bool { return p.Nombre == nombre })]
	}
	crear := func(nombre string, codigoBarras *string, elegida *domain.ImagenElegida) error {
		return f.products.Create(f.negocio.ID, domain.CreateProductInput{Nombre: nombre, SucursalID: f.sucursal.ID, UsuarioID: f.usuario.ID, PrecioVenta: 10, GenerarSKUInterno: true, CodigoBarras: codigoBarras, Imagen: elegida})
	}
	editar := func(nombre string, cambio func(*domain.UpdateProductInput)) error {
		actual := fila(nombre)
		input := domain.UpdateProductInput{SucursalID: f.sucursal.ID, UsuarioID: f.usuario.ID, Nombre: nombre, PrecioVenta: actual.Precio, CodigoBarras: actual.CodigoBarras, ImagenURL: actual.ImagenURL}
		cambio(&input)
		return f.products.Update(f.negocio.ID, actual.ID, input)
	}

	// Foto propia en un producto sin código de barras.
	foto := f.subirFoto(t, f.usuario.ID, 30)
	if err := crear("Pan de la casa", nil, &foto); err != nil {
		t.Fatal(err)
	}
	pan := fila("Pan de la casa")
	if pan.ImagenOrigen == nil || *pan.ImagenOrigen != domain.ImagenPropia || !strings.HasPrefix(*pan.ImagenURL, "http://imagenes.prueba/productos/") || pan.MiniaturaURL == nil {
		t.Fatalf("producto con foto propia: %+v", pan)
	}
	// La misma foto no sirve para dos productos, ni una ajena para nadie.
	if err := crear("Copia", nil, &foto); !errors.Is(err, domain.ErrImagenNoDisponible) {
		t.Fatalf("foto usada dos veces: %v", err)
	}
	if _, err := f.fotos.Resolver(ctx, uuid.New(), foto); !errors.Is(err, domain.ErrImagenNoDisponible) {
		t.Fatalf("foto de otro negocio: %v", err)
	}
	// Un alta que falla libera la foto para volver a intentar.
	segunda := f.subirFoto(t, f.usuario.ID, 60)
	malo := "12"
	if err := crear("Con error", &malo, &segunda); err == nil {
		t.Fatal("el código inválido debía fallar")
	}
	if err := crear("Con error", nil, &segunda); err != nil {
		t.Fatalf("la foto quedó apartada: %v", err)
	}
	// Editar sin tocar la imagen conserva su origen.
	if err := editar("Pan de la casa", func(i *domain.UpdateProductInput) { i.PrecioVenta, i.PuedeCambiarPrecio = 12, true }); err != nil {
		t.Fatal(err)
	}
	if pan = fila("Pan de la casa"); pan.ImagenOrigen == nil || pan.MiniaturaURL == nil {
		t.Fatal("editar el precio perdió el origen de la imagen")
	}
	// Guardar otra vez con la misma foto no falla.
	if err := editar("Pan de la casa", func(i *domain.UpdateProductInput) { i.Imagen = &foto }); err != nil {
		t.Fatal(err)
	}
	// Al cambiarla por una del catálogo, la propia se retira.
	if err := editar("Pan de la casa", func(i *domain.UpdateProductInput) {
		i.Imagen = &domain.ImagenElegida{Origen: domain.ImagenCatalogo, ID: imagen.ID}
	}); err != nil {
		t.Fatal(err)
	}
	var retirados int64
	f.db.Model(&archivodomain.Archivo{}).Where("grupo_id = ? AND estado = ?", foto.ID, archivodomain.EstadoRetirado).Count(&retirados)
	if pan = fila("Pan de la casa"); *pan.ImagenOrigen != domain.ImagenCatalogo || *pan.ImagenURL != imagen.URL || retirados != 3 {
		t.Fatalf("cambio a catálogo: %+v, %d retirados", pan, retirados)
	}
	if err := editar("Pan de la casa", func(i *domain.UpdateProductInput) { i.ImagenURL = nil }); err != nil || fila("Pan de la casa").ImagenURL != nil {
		t.Fatalf("quitar imagen: %v", err)
	}
	if err := editar("Arroz", func(i *domain.UpdateProductInput) { mala := "http://externo.example/x.jpg"; i.ImagenURL = &mala }); err == nil {
		t.Fatal("una dirección externa sin HTTPS debía rechazarse")
	}

	// Asignación masiva: solo el producto sin imagen cuyo código coincide.
	if err := crear("Bebida con código", &codigo, nil); err != nil {
		t.Fatal(err)
	}
	vista, err := f.fotos.VistaPreviaAsignacion(ctx, f.negocio.ID)
	if err != nil || len(vista.Items) != 1 || vista.Items[0].Producto != "Bebida con código" || vista.SinImagen < 2 {
		t.Fatalf("vista previa: %+v %v", vista, err)
	}
	if fila("Bebida con código").ImagenURL != nil {
		t.Fatal("la vista previa cambió el producto")
	}
	par := imagenapp.ParAsignado{ProductoID: vista.Items[0].ProductoID, ImagenID: vista.Items[0].ImagenID}
	inventado := imagenapp.ParAsignado{ProductoID: f.productoID(t, "Leche"), ImagenID: par.ImagenID}
	if total, err := f.fotos.Asignar(ctx, f.negocio.ID, []imagenapp.ParAsignado{inventado}); err != nil || total != 0 {
		t.Fatalf("se asignó una pareja que no coincide: %d %v", total, err)
	}
	if total, err := f.fotos.Asignar(ctx, uuid.New(), []imagenapp.ParAsignado{par}); err != nil || total != 0 {
		t.Fatalf("otro negocio modificó el producto: %d %v", total, err)
	}
	if total, err := f.fotos.Asignar(ctx, f.negocio.ID, []imagenapp.ParAsignado{par, inventado}); err != nil || total != 1 {
		t.Fatalf("asignar: %d %v", total, err)
	}
	if total, err := f.fotos.Asignar(ctx, f.negocio.ID, []imagenapp.ParAsignado{par}); err != nil || total != 0 {
		t.Fatalf("asignar otra vez: %d %v", total, err)
	}
	// Un producto cuyas variantes tienen imágenes distintas se propone, pero avisando.
	var otroCodigo string
	f.db.Table("catalogo_imagen_codigos").Where("imagen_id <> ?", imagen.ID).Order("codigo").Limit(1).Pluck("codigo", &otroCodigo)
	if err := crear("Bebida con sabores", &otroCodigo, nil); err != nil {
		t.Fatal(err)
	}
	sabores := f.productoID(t, "Bebida con sabores")
	variante := domain.ProductoVariante{ID: uuid.New(), ProductoID: sabores, FamiliaProductoID: sabores, Clave: "sabor=otro", Activo: true}
	if err := f.db.Create(&variante).Error; err != nil {
		t.Fatal(err)
	}
	if err := f.db.Exec("UPDATE producto_codigos SET producto_id = NULL, producto_variante_id = ? WHERE producto_id = ? AND codigo = ?", variante.ID, f.productoID(t, "Bebida con código"), codigo).Error; err != nil {
		t.Fatal(err)
	}
	vista, err = f.fotos.VistaPreviaAsignacion(ctx, f.negocio.ID)
	if err != nil || len(vista.Items) != 1 || vista.Items[0].ProductoID != sabores || vista.Items[0].Distintas != 2 || vista.Dudosos != 1 {
		t.Fatalf("variantes con imágenes distintas: %+v %v", vista, err)
	}
	if total, err := f.fotos.Asignar(ctx, f.negocio.ID, []imagenapp.ParAsignado{{ProductoID: sabores, ImagenID: vista.Items[0].ImagenID}}); err != nil || total != 1 {
		t.Fatalf("asignar con variantes: %d %v", total, err)
	}
	// Archivar deja de ofrecerla, pero el producto la conserva.
	if _, err := f.catalogo.CambiarEstado(ctx, f.usuario.ID, []uuid.UUID{imagen.ID}, imagendomain.EstadoArchivada); err != nil {
		t.Fatal(err)
	}
	if sugerida, _ := f.fotos.PorCodigo(ctx, codigo); sugerida != nil || *fila("Bebida con código").ImagenURL != imagen.URL {
		t.Fatal("archivar no se comportó como se espera")
	}
	if _, err := f.catalogo.CambiarEstado(ctx, f.usuario.ID, []uuid.UUID{imagen.ID}, imagendomain.EstadoPublicada); err != nil {
		t.Fatal(err)
	}
}

func TestSoloAdminCatalogoModificaImagenes(t *testing.T) {
	f := nuevoArchivosFixture(t)
	gin.SetMode(gin.TestMode)
	repo := plataformainfra.NewRepository(f.db)
	service := plataformaapp.NewService(repo)
	asignaciones := plataformaapp.NewAssignmentService(repo)
	handler := imagenhttp.NewPlataformaHandler(f.catalogo)
	verificado := time.Now().UTC()
	cuenta := func(correo string, roles ...string) http.Handler {
		usuario := cuentadomain.Usuario{ID: uuid.New(), Correo: correo, HashContrasena: "no-usada", Estado: "activo", CorreoVerificadoEn: &verificado}
		if err := f.db.Create(&usuario).Error; err != nil {
			t.Fatal(err)
		}
		for _, rol := range roles {
			if r, err := asignaciones.Asignar(context.Background(), correo, rol, "prueba"); err != nil || !r.Asignado || r.Rol != rol {
				t.Fatalf("asignar %s: %+v %v", rol, r, err)
			}
		}
		router := gin.New()
		router.Use(transporthttp.RequireAuth(transporthttp.SessionAuthenticatorFunc(func(string) (cuentaapp.AuthenticatedSession, error) {
			return cuentaapp.AuthenticatedSession{UserID: usuario.ID}, nil
		}), "session"), plataformahttp.RequireRol(service, plataformadomain.RolAdminLectura, plataformadomain.RolAdminCatalogo))
		router.GET("/imagenes", handler.Listar)
		gestion := router.Group("", plataformahttp.RequireRol(service, plataformadomain.RolAdminCatalogo))
		gestion.POST("/imagenes/carpetas", handler.CrearCarpeta)
		gestion.POST("/imagenes/cargas", handler.Preparar)
		return router
	}
	for i, caso := range []struct {
		roles       []string
		ver, editar int
	}{
		{[]string{plataformadomain.RolAdminLectura}, 200, 403},
		{[]string{plataformadomain.RolAdminCatalogo}, 200, 201},
		{[]string{plataformadomain.RolAdminLectura, plataformadomain.RolAdminCatalogo}, 200, 201},
		{nil, 403, 403},
	} {
		router := cuenta(fmt.Sprintf("plataforma%d@example.com", i), caso.roles...)
		if r := pedir(t, router, http.MethodGet, "/imagenes", nil); r.Code != caso.ver {
			t.Fatalf("%v ver: %d", caso.roles, r.Code)
		}
		if r := pedir(t, router, http.MethodPost, "/imagenes/carpetas", map[string]string{"nombre": fmt.Sprintf("Carpeta %d", i)}); r.Code != caso.editar {
			t.Fatalf("%v crear carpeta: %d %s", caso.roles, r.Code, r.Body)
		}
	}
	// Quitar un rol conserva el otro.
	if r, err := asignaciones.Retirar(context.Background(), "plataforma2@example.com", plataformadomain.RolAdminCatalogo, "prueba"); err != nil || !r.Asignado {
		t.Fatal(err)
	}
	admins, err := asignaciones.Listar(context.Background())
	if err != nil || len(admins) != 3 {
		t.Fatalf("roles asignados: %+v %v", admins, err)
	}
}

func huella(datos []byte) string {
	suma := sha256.Sum256(datos)
	return hex.EncodeToString(suma[:])
}
