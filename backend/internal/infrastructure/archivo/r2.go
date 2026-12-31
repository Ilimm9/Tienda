// Package archivo implementa el almacén de archivos sobre Cloudflare R2 (API compatible con S3) y su registro en la base.
package archivo

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"time"

	aplicacion "tienda/backend/internal/application/archivo"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
)

type R2Config struct {
	Endpoint, AccessKeyID, SecretAccessKey string
	BucketPrivado, BucketPublico           string
}

type R2 struct {
	cliente *s3.Client
	firmas  *s3.PresignClient
	buckets map[aplicacion.Deposito]string
}

// NewR2 no hace llamadas de red: si R2 está caído, la aplicación arranca igual.
func NewR2(config R2Config) *R2 {
	// Go conserva 2 conexiones por servidor; en una carga masiva casi todas volverían a negociar TLS.
	transporte := http.DefaultTransport.(*http.Transport).Clone()
	transporte.MaxIdleConnsPerHost = 32
	cliente := s3.New(s3.Options{
		BaseEndpoint: aws.String(config.Endpoint),
		Region:       "auto",
		Credentials:  aws.NewCredentialsCache(credentials.NewStaticCredentialsProvider(config.AccessKeyID, config.SecretAccessKey, "")),
		UsePathStyle: true,
		HTTPClient:   &http.Client{Timeout: 20 * time.Second, Transport: transporte},
		// R2 no admite las sumas que el SDK agrega por defecto a las direcciones firmadas.
		RequestChecksumCalculation: aws.RequestChecksumCalculationWhenRequired,
		ResponseChecksumValidation: aws.ResponseChecksumValidationWhenRequired,
		RetryMaxAttempts:           2,
	})
	return &R2{cliente: cliente, firmas: s3.NewPresignClient(cliente), buckets: map[aplicacion.Deposito]string{
		aplicacion.Privado: config.BucketPrivado, aplicacion.Publico: config.BucketPublico}}
}

func (r *R2) FirmarSubida(ctx context.Context, clave, tipo string, tamano int64, vigencia time.Duration) (string, error) {
	firma, err := r.firmas.PresignPutObject(ctx, &s3.PutObjectInput{Bucket: aws.String(r.buckets[aplicacion.Privado]), Key: aws.String(clave),
		ContentType: aws.String(tipo), ContentLength: aws.Int64(tamano)}, s3.WithPresignExpires(vigencia))
	if err != nil {
		return "", err
	}
	return firma.URL, nil
}

func (r *R2) FirmarLectura(ctx context.Context, clave, tipo string, vigencia time.Duration) (string, error) {
	firma, err := r.firmas.PresignGetObject(ctx, &s3.GetObjectInput{Bucket: aws.String(r.buckets[aplicacion.Privado]), Key: aws.String(clave),
		ResponseContentType: aws.String(tipo), ResponseContentDisposition: aws.String("inline"), ResponseCacheControl: aws.String("private, no-store")}, s3.WithPresignExpires(vigencia))
	if err != nil {
		return "", err
	}
	return firma.URL, nil
}

func (r *R2) Leer(ctx context.Context, deposito aplicacion.Deposito, clave string, maximo int64) ([]byte, error) {
	objeto, err := r.cliente.GetObject(ctx, &s3.GetObjectInput{Bucket: aws.String(r.buckets[deposito]), Key: aws.String(clave)})
	if err != nil {
		var noExiste *types.NoSuchKey
		if errors.As(err, &noExiste) {
			return nil, aplicacion.ErrObjetoNoExiste
		}
		return nil, err
	}
	defer objeto.Body.Close()
	datos, err := io.ReadAll(io.LimitReader(objeto.Body, maximo+1))
	if err != nil {
		return nil, err
	}
	if int64(len(datos)) > maximo {
		return nil, aplicacion.ErrObjetoGrande
	}
	return datos, nil
}

func (r *R2) Guardar(ctx context.Context, deposito aplicacion.Deposito, clave, tipo string, datos []byte) error {
	cache := "private, no-store"
	if deposito == aplicacion.Publico {
		// La clave cambia con cada versión: el navegador puede conservarla siempre.
		cache = "public, max-age=31536000, immutable"
	}
	_, err := r.cliente.PutObject(ctx, &s3.PutObjectInput{Bucket: aws.String(r.buckets[deposito]), Key: aws.String(clave), Body: bytes.NewReader(datos),
		ContentLength: aws.Int64(int64(len(datos))), ContentType: aws.String(tipo), CacheControl: aws.String(cache)})
	return err
}

func (r *R2) Borrar(ctx context.Context, deposito aplicacion.Deposito, clave string) error {
	_, err := r.cliente.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: aws.String(r.buckets[deposito]), Key: aws.String(clave)})
	return err
}

var _ aplicacion.AlmacenArchivos = (*R2)(nil)
