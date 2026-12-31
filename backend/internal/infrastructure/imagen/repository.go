// Package imagen guarda las carpetas y las imágenes del catálogo de Stockion.
package imagen

import (
	"context"
	"errors"
	"slices"
	"strings"

	aplicacion "tienda/backend/internal/application/imagen"
	dominio "tienda/backend/internal/domain/imagen"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

// candadoCarpetas serializa los cambios del árbol; candadoCatalogo, los de imágenes y códigos.
const (
	candadoCarpetas = 7208001
	candadoCatalogo = 7208002
	// descendientes parte de una carpeta y baja por todo su árbol.
	descendientes = `WITH RECURSIVE arbol AS (SELECT id FROM catalogo_carpetas WHERE id = ? UNION SELECT c.id FROM catalogo_carpetas c JOIN arbol a ON c.padre_id = a.id) SELECT id FROM arbol`
)

func candado(tx *gorm.DB, numero int) error {
	return tx.Exec(`SELECT pg_advisory_xact_lock(?)`, numero).Error
}

func repetido(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

func (r *Repository) Carpetas(ctx context.Context, publicadas bool) ([]aplicacion.CarpetaVista, error) {
	carpetas := make([]dominio.Carpeta, 0)
	if err := r.db.WithContext(ctx).Order("lower(nombre)").Find(&carpetas).Error; err != nil {
		return nil, err
	}
	var conteos []struct {
		CarpetaID uuid.UUID
		Total     int
	}
	consulta := r.db.WithContext(ctx).Table("catalogo_imagenes").Select("carpeta_id, COUNT(*) AS total").Where("carpeta_id IS NOT NULL").Group("carpeta_id")
	if publicadas {
		consulta = consulta.Where("estado = ?", dominio.EstadoPublicada)
	} else {
		consulta = consulta.Where("estado <> ?", dominio.EstadoArchivada)
	}
	if err := consulta.Scan(&conteos).Error; err != nil {
		return nil, err
	}
	padres := make(map[uuid.UUID]*uuid.UUID, len(carpetas))
	for _, carpeta := range carpetas {
		padres[carpeta.ID] = carpeta.PadreID
	}
	totales := map[uuid.UUID]int{}
	for _, conteo := range conteos {
		actual := &conteo.CarpetaID
		for nivel := 0; actual != nil && nivel <= dominio.NivelesMaximos; nivel++ {
			totales[*actual] += conteo.Total
			actual = padres[*actual]
		}
	}
	vistas := make([]aplicacion.CarpetaVista, 0, len(carpetas))
	for _, carpeta := range carpetas {
		if publicadas && totales[carpeta.ID] == 0 {
			continue
		}
		vistas = append(vistas, aplicacion.CarpetaVista{Carpeta: carpeta, Imagenes: totales[carpeta.ID]})
	}
	return vistas, nil
}

// nivelDe cuenta los ancestros de una carpeta, incluida ella; 0 es la raíz.
func nivelDe(tx *gorm.DB, id *uuid.UUID) (int, error) {
	if id == nil {
		return 0, nil
	}
	var nivel int
	if err := tx.Raw(`WITH RECURSIVE ruta AS (SELECT id, padre_id, 1 AS nivel FROM catalogo_carpetas WHERE id = ?
		UNION ALL SELECT c.id, c.padre_id, r.nivel + 1 FROM catalogo_carpetas c JOIN ruta r ON c.id = r.padre_id WHERE r.nivel < 50) SELECT COALESCE(MAX(nivel), 0) FROM ruta`, *id).Scan(&nivel).Error; err != nil {
		return 0, err
	}
	if nivel == 0 {
		return 0, dominio.ErrCarpetaNoExiste
	}
	return nivel, nil
}

func (r *Repository) CrearCarpeta(ctx context.Context, carpeta *dominio.Carpeta) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := candado(tx, candadoCarpetas); err != nil {
			return err
		}
		return crearCarpeta(tx, carpeta)
	})
}

func crearCarpeta(tx *gorm.DB, carpeta *dominio.Carpeta) error {
	nivel, err := nivelDe(tx, carpeta.PadreID)
	if err != nil {
		return err
	}
	if nivel >= dominio.NivelesMaximos {
		return dominio.ErrCarpetaProfunda
	}
	if err := tx.Create(carpeta).Error; err != nil {
		if repetido(err) {
			return dominio.ErrCarpetaRepetida
		}
		return err
	}
	return nil
}

func (r *Repository) CambiarCarpeta(ctx context.Context, id uuid.UUID, nombre *string, mover bool, padreID *uuid.UUID) (dominio.Carpeta, error) {
	var carpeta dominio.Carpeta
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := candado(tx, candadoCarpetas); err != nil {
			return err
		}
		if err := tx.First(&carpeta, "id = ?", id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return dominio.ErrCarpetaNoExiste
			}
			return err
		}
		if nombre != nil {
			carpeta.Nombre = *nombre
		}
		if mover {
			if padreID != nil {
				var debajo []uuid.UUID
				if err := tx.Raw(descendientes, id).Scan(&debajo).Error; err != nil {
					return err
				}
				if slices.Contains(debajo, *padreID) {
					return dominio.ErrCarpetaCiclo
				}
			}
			nivel, err := nivelDe(tx, padreID)
			if err != nil {
				return err
			}
			var altura int
			if err := tx.Raw(`WITH RECURSIVE arbol AS (SELECT id, 1 AS nivel FROM catalogo_carpetas WHERE id = ?
				UNION ALL SELECT c.id, a.nivel + 1 FROM catalogo_carpetas c JOIN arbol a ON c.padre_id = a.id WHERE a.nivel < 50) SELECT MAX(nivel) FROM arbol`, id).Scan(&altura).Error; err != nil {
				return err
			}
			if nivel+altura > dominio.NivelesMaximos {
				return dominio.ErrCarpetaProfunda
			}
			carpeta.PadreID = padreID
		}
		if err := tx.Model(&carpeta).Select("nombre", "padre_id", "actualizado_en").Updates(&carpeta).Error; err != nil {
			if repetido(err) {
				return dominio.ErrCarpetaRepetida
			}
			return err
		}
		return nil
	})
	return carpeta, err
}

func (r *Repository) EliminarCarpeta(ctx context.Context, id uuid.UUID) (dominio.Carpeta, error) {
	var carpeta dominio.Carpeta
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Los dos candados: ni una subcarpeta ni una imagen pueden entrar mientras se comprueba que está vacía.
		if err := candado(tx, candadoCarpetas); err != nil {
			return err
		}
		if err := candado(tx, candadoCatalogo); err != nil {
			return err
		}
		if err := tx.First(&carpeta, "id = ?", id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return dominio.ErrCarpetaNoExiste
			}
			return err
		}
		var contenido int64
		if err := tx.Raw(`SELECT (SELECT COUNT(*) FROM catalogo_carpetas WHERE padre_id = ?) + (SELECT COUNT(*) FROM catalogo_imagenes WHERE carpeta_id = ?)`, id, id).Scan(&contenido).Error; err != nil {
			return err
		}
		if contenido > 0 {
			return dominio.ErrCarpetaConDatos
		}
		return tx.Delete(&carpeta).Error
	})
	return carpeta, err
}

func (r *Repository) AsegurarRuta(ctx context.Context, base *uuid.UUID, ruta []string) (*uuid.UUID, error) {
	actual := base
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := candado(tx, candadoCarpetas); err != nil {
			return err
		}
		if _, err := nivelDe(tx, base); err != nil {
			return err
		}
		for _, nombre := range ruta {
			consulta := tx.Where("lower(nombre) = lower(?)", nombre)
			if actual == nil {
				consulta = consulta.Where("padre_id IS NULL")
			} else {
				consulta = consulta.Where("padre_id = ?", *actual)
			}
			var carpeta dominio.Carpeta
			err := consulta.Take(&carpeta).Error
			if errors.Is(err, gorm.ErrRecordNotFound) {
				carpeta = dominio.Carpeta{Nombre: nombre, PadreID: actual}
				err = crearCarpeta(tx, &carpeta)
			}
			if err != nil {
				return err
			}
			siguiente := carpeta.ID
			actual = &siguiente
		}
		return nil
	})
	return actual, err
}

func conCodigos(tx *gorm.DB) *gorm.DB {
	return tx.Preload("Codigos", func(db *gorm.DB) *gorm.DB { return db.Order("creado_en, codigo") })
}

func escaparLike(texto string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(texto)
}

func (r *Repository) Listar(ctx context.Context, filtro aplicacion.Filtro) ([]dominio.Imagen, int64, error) {
	consulta := r.db.WithContext(ctx).Model(&dominio.Imagen{})
	buscando := filtro.Texto != "" || filtro.Estado != "" || filtro.SinCodigo || filtro.Subcarpetas
	switch {
	case filtro.CarpetaID != nil && buscando:
		consulta = consulta.Where("carpeta_id IN ("+descendientes+")", *filtro.CarpetaID)
	case filtro.CarpetaID != nil:
		consulta = consulta.Where("carpeta_id = ?", *filtro.CarpetaID)
	case !buscando:
		consulta = consulta.Where("carpeta_id IS NULL")
	}
	if filtro.Estado != "" {
		consulta = consulta.Where("estado = ?", filtro.Estado)
	} else {
		consulta = consulta.Where("estado <> ?", dominio.EstadoArchivada)
	}
	if filtro.SinCodigo {
		consulta = consulta.Where("NOT EXISTS (SELECT 1 FROM catalogo_imagen_codigos k WHERE k.imagen_id = catalogo_imagenes.id)")
	}
	// Cada palabra debe aparecer: «coca lata» encuentra «Coca-Cola original lata 355 ml».
	for _, palabra := range strings.Fields(filtro.Texto) {
		patron := "%" + escaparLike(palabra) + "%"
		consulta = consulta.Where(`(translate(lower(descripcion), 'áéíóúüñ', 'aeiouun') LIKE translate(lower(?), 'áéíóúüñ', 'aeiouun') OR nombre_base LIKE lower(?)
			OR EXISTS (SELECT 1 FROM catalogo_imagen_codigos k WHERE k.imagen_id = catalogo_imagenes.id AND k.codigo LIKE ?))`, patron, patron, patron)
	}
	var total int64
	if err := consulta.Session(&gorm.Session{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	imagenes := make([]dominio.Imagen, 0)
	err := conCodigos(consulta.Session(&gorm.Session{})).Order("lower(descripcion), id").
		Limit(filtro.PorPagina).Offset((filtro.Pagina - 1) * filtro.PorPagina).Find(&imagenes).Error
	return imagenes, total, err
}

func (r *Repository) PorNombres(ctx context.Context, nombres []string) (map[string]dominio.Imagen, error) {
	return r.mapa(ctx, "nombre_base", nombres, func(imagen dominio.Imagen) string { return imagen.NombreBase })
}

func (r *Repository) PorHuellas(ctx context.Context, huellas []string) (map[string]dominio.Imagen, error) {
	return r.mapa(ctx, "huella", huellas, func(imagen dominio.Imagen) string { return imagen.Huella })
}

func (r *Repository) mapa(ctx context.Context, columna string, valores []string, llave func(dominio.Imagen) string) (map[string]dominio.Imagen, error) {
	resultado := make(map[string]dominio.Imagen, len(valores))
	if len(valores) == 0 {
		return resultado, nil
	}
	var imagenes []dominio.Imagen
	if err := r.db.WithContext(ctx).Where(columna+" IN ?", valores).Find(&imagenes).Error; err != nil {
		return nil, err
	}
	for _, imagen := range imagenes {
		resultado[llave(imagen)] = imagen
	}
	return resultado, nil
}

func (r *Repository) PorID(ctx context.Context, id uuid.UUID) (dominio.Imagen, error) {
	var imagen dominio.Imagen
	err := conCodigos(r.db.WithContext(ctx)).First(&imagen, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return imagen, dominio.ErrImagenNoExiste
	}
	return imagen, err
}

func (r *Repository) PorCodigos(ctx context.Context, codigos []string) (map[string]dominio.Imagen, error) {
	resultado := map[string]dominio.Imagen{}
	// PostgreSQL limita los parámetros por consulta; un negocio puede tener miles de códigos.
	for lote := range slices.Chunk(codigos, 5000) {
		var filas []struct {
			dominio.Imagen
			CodigoBuscado string
		}
		if err := r.db.WithContext(ctx).Table("catalogo_imagen_codigos k").Select("i.*, k.codigo AS codigo_buscado").
			Joins("JOIN catalogo_imagenes i ON i.id = k.imagen_id").Where("k.codigo IN ? AND i.estado = ?", lote, dominio.EstadoPublicada).Scan(&filas).Error; err != nil {
			return nil, err
		}
		for _, fila := range filas {
			resultado[fila.CodigoBuscado] = fila.Imagen
		}
	}
	return resultado, nil
}

func (r *Repository) GuardarSubida(ctx context.Context, imagen dominio.Imagen, codigos []string, aprobada bool) (aplicacion.Guardado, error) {
	var guardado aplicacion.Guardado
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := candado(tx, candadoCatalogo); err != nil {
			return err
		}
		var repetida dominio.Imagen
		err := tx.Where("huella = ? AND nombre_base <> ?", imagen.Huella, imagen.NombreBase).Take(&repetida).Error
		if err == nil {
			guardado = aplicacion.Guardado{Resultado: aplicacion.ResultadoRepetida, Avisos: []string{"Es el mismo dibujo que «" + repetida.Descripcion + "»."}}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		var actual dominio.Imagen
		err = tx.Where("nombre_base = ?", imagen.NombreBase).Take(&actual).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			if _, err := nivelDe(tx, imagen.CarpetaID); err != nil {
				return err
			}
			imagen.Estado = dominio.EstadoPorRevisar
			if aprobada {
				imagen.Estado = dominio.EstadoPublicada
			}
			if err := tx.Omit("Codigos").Create(&imagen).Error; err != nil {
				return err
			}
			guardado.Resultado = aplicacion.ResultadoNueva
			_, guardado.Avisos, err = agregarCodigos(tx, imagen.ID, codigos)
			return err
		}
		if err != nil {
			return err
		}
		// Misma subida repetida porque se perdió la respuesta.
		if actual.GrupoID == imagen.GrupoID {
			guardado.Resultado = aplicacion.ResultadoNueva
			return nil
		}
		_, avisos, err := completar(tx, actual, imagen, codigos, aprobada)
		if err != nil {
			return err
		}
		guardado.Avisos = avisos
		if actual.HuellaVersion == imagen.HuellaVersion {
			guardado.Resultado = aplicacion.ResultadoIgual
			return nil
		}
		cambios := map[string]any{"grupo_id": imagen.GrupoID, "clave_grande": imagen.ClaveGrande, "clave_mediana": imagen.ClaveMediana, "clave_chica": imagen.ClaveChica,
			"huella": imagen.Huella, "huella_version": imagen.HuellaVersion, "subida_por": imagen.SubidaPor}
		// Un dibujo distinto se vuelve a revisar; una archivada sigue archivada.
		if actual.Estado == dominio.EstadoPublicada && !aprobada {
			cambios["estado"] = dominio.EstadoPorRevisar
		}
		guardado.Resultado = aplicacion.ResultadoVersion
		return tx.Model(&dominio.Imagen{}).Where("id = ?", actual.ID).Updates(cambios).Error
	})
	return guardado, err
}

func (r *Repository) Completar(ctx context.Context, imagenID uuid.UUID, datos dominio.Imagen, codigos []string, aprobada bool) (bool, []string, error) {
	var cambio bool
	var avisos []string
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := candado(tx, candadoCatalogo); err != nil {
			return err
		}
		var actual dominio.Imagen
		if err := tx.First(&actual, "id = ?", imagenID).Error; err != nil {
			return err
		}
		var err error
		cambio, avisos, err = completar(tx, actual, datos, codigos, aprobada)
		return err
	})
	return cambio, avisos, err
}

func completar(tx *gorm.DB, actual, datos dominio.Imagen, codigos []string, aprobada bool) (bool, []string, error) {
	cambios := map[string]any{}
	if datos.Descripcion != "" && (actual.Descripcion == "" || actual.Descripcion == dominio.DescripcionDesdeNombre(actual.NombreBase)) && datos.Descripcion != actual.Descripcion {
		cambios["descripcion"] = datos.Descripcion
	}
	if actual.Contenido == nil && datos.Contenido != nil {
		cambios["contenido"] = *datos.Contenido
	}
	if actual.Unidad == nil && datos.Unidad != nil {
		cambios["unidad"] = *datos.Unidad
	}
	if actual.Envase == nil && datos.Envase != nil {
		cambios["envase"] = *datos.Envase
	}
	if datos.Retornable && !actual.Retornable {
		cambios["retornable"] = true
	}
	if aprobada && actual.Estado == dominio.EstadoPorRevisar {
		cambios["estado"] = dominio.EstadoPublicada
	}
	if len(cambios) > 0 {
		if err := tx.Model(&dominio.Imagen{}).Where("id = ?", actual.ID).Updates(cambios).Error; err != nil {
			return false, nil, err
		}
	}
	nuevos, avisos, err := agregarCodigos(tx, actual.ID, codigos)
	return len(cambios) > 0 || nuevos > 0, avisos, err
}

// agregarCodigos nunca le quita un código a otra imagen: lo avisa.
func agregarCodigos(tx *gorm.DB, imagenID uuid.UUID, codigos []string) (int64, []string, error) {
	var nuevos int64
	avisos := []string{}
	for _, codigo := range codigos {
		alta := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&dominio.Codigo{Codigo: codigo, ImagenID: imagenID})
		if alta.Error != nil {
			return 0, nil, alta.Error
		}
		if alta.RowsAffected > 0 {
			nuevos++
			continue
		}
		dueno, err := duenoDe(tx, codigo)
		if err != nil {
			return 0, nil, err
		}
		if dueno.ID != imagenID {
			avisos = append(avisos, "El código "+codigo+" ya está en «"+dueno.Descripcion+"».")
		}
	}
	return nuevos, avisos, nil
}

func duenoDe(tx *gorm.DB, codigo string) (dominio.Imagen, error) {
	var dueno dominio.Imagen
	err := tx.Joins("JOIN catalogo_imagen_codigos k ON k.imagen_id = catalogo_imagenes.id").Where("k.codigo = ?", codigo).Take(&dueno).Error
	return dueno, err
}

func (r *Repository) Editar(ctx context.Context, id uuid.UUID, descripcion string, codigos []string) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := candado(tx, candadoCatalogo); err != nil {
			return err
		}
		cambio := tx.Model(&dominio.Imagen{}).Where("id = ?", id).Update("descripcion", descripcion)
		if cambio.Error != nil {
			return cambio.Error
		}
		if cambio.RowsAffected == 0 {
			return dominio.ErrImagenNoExiste
		}
		quitar := tx.Where("imagen_id = ?", id)
		if len(codigos) > 0 {
			quitar = quitar.Where("codigo NOT IN ?", codigos)
		}
		if err := quitar.Delete(&dominio.Codigo{}).Error; err != nil {
			return err
		}
		for _, codigo := range codigos {
			alta := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&dominio.Codigo{Codigo: codigo, ImagenID: id})
			if alta.Error != nil {
				return alta.Error
			}
			if alta.RowsAffected > 0 {
				continue
			}
			dueno, err := duenoDe(tx, codigo)
			if err != nil {
				return err
			}
			if dueno.ID != id {
				return dominio.ErrCodigoOcupado{Codigo: codigo, Descripcion: dueno.Descripcion}
			}
		}
		return nil
	})
}

func (r *Repository) Mover(ctx context.Context, ids []uuid.UUID, carpetaID *uuid.UUID) (int64, error) {
	var total int64
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := candado(tx, candadoCatalogo); err != nil {
			return err
		}
		if _, err := nivelDe(tx, carpetaID); err != nil {
			return err
		}
		cambio := tx.Model(&dominio.Imagen{}).Where("id IN ?", ids).Update("carpeta_id", carpetaID)
		total = cambio.RowsAffected
		return cambio.Error
	})
	return total, err
}

func (r *Repository) CambiarEstado(ctx context.Context, ids []uuid.UUID, estado string) (int64, error) {
	cambio := r.db.WithContext(ctx).Model(&dominio.Imagen{}).Where("id IN ? AND estado <> ?", ids, estado).Update("estado", estado)
	return cambio.RowsAffected, cambio.Error
}

var _ aplicacion.Repository = (*Repository)(nil)
