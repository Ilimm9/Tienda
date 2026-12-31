package main

import (
	"context"
	"log"
	"time"

	archivoapplication "tienda/backend/internal/application/archivo"
	"tienda/backend/internal/config"
	archivoinfra "tienda/backend/internal/infrastructure/archivo"

	"gorm.io/gorm"
)

// newArchivos arma el almacén. Sin R2 configurado la aplicación funciona igual y la carga queda desactivada.
func newArchivos(cfg config.R2Config, db *gorm.DB) *archivoapplication.Service {
	opciones := archivoapplication.Config{}
	switch {
	case !cfg.Disponible():
		log.Print("archivos: R2 no está configurado; la carga de comprobantes e imágenes queda desactivada")
	default:
		opciones.Almacen = archivoinfra.NewR2(archivoinfra.R2Config{Endpoint: cfg.Endpoint, AccessKeyID: cfg.AccessKeyID, SecretAccessKey: cfg.SecretAccessKey,
			BucketPrivado: cfg.Bucket, BucketPublico: cfg.BucketImagenes})
		if cfg.ImagenesDisponibles() {
			opciones.URLPublica = cfg.ImagenesURL
		} else {
			log.Print("archivos: falta R2_BUCKET_IMAGENES o R2_IMAGENES_URL; las imágenes de producto quedan desactivadas")
		}
	}
	return archivoapplication.NewService(archivoinfra.NewRepository(db), opciones)
}

// limpiarArchivos corre al arrancar y cada 6 horas.
func limpiarArchivos(service *archivoapplication.Service) {
	ticker := time.NewTicker(6 * time.Hour)
	defer ticker.Stop()
	for {
		ctx, cancelar := context.WithTimeout(context.Background(), 30*time.Minute)
		if err := service.Limpiar(ctx); err != nil {
			log.Printf("archivos: limpieza incompleta: %v", err)
		}
		cancelar()
		<-ticker.C
	}
}
