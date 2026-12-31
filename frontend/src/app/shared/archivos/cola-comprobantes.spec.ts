import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { ArchivosService } from './archivos.service';
import { ColaComprobantes } from './cola-comprobantes';
import { ajustar } from './reducir-imagen';

const pdf = (nombre: string, contenido: BlobPart = '%PDF-1.7') => new File([contenido], nombre, { type: 'application/pdf' });

describe('ColaComprobantes', () => {
  let numero = 0;
  const firmar = vi.fn(() => of({ firmas: [{ id: `archivo-${++numero}`, url: 'https://r2', tipo: 'application/pdf' }] }));
  const terminar = vi.fn(() => of({}));
  const subir = vi.fn(() => Promise.resolve());
  const nueva = () => new ColaComprobantes({ subir } as unknown as ArchivosService, { firmar, terminar });

  beforeEach(() => {
    vi.clearAllMocks();
    numero = 0;
    URL.createObjectURL ??= () => 'blob:prueba';
    URL.revokeObjectURL ??= () => undefined;
  });

  it('sube en orden y entrega los identificadores listos', async () => {
    const cola = nueva();
    cola.agregar([pdf('a.pdf'), pdf('b.pdf')]);
    expect(cola.pendientes()).toBe(true);
    await cola.esperar(1000);
    expect(cola.listos()).toEqual(['archivo-1', 'archivo-2']);
    expect(cola.pendientes()).toBe(false);
  });

  it('una falla se explica, se reintenta y no bloquea a la siguiente', async () => {
    firmar.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503, error: { mensaje: 'Almacén caído', reintentable: true } })) as never);
    const cola = nueva();
    cola.agregar([pdf('a.pdf'), pdf('b.pdf')]);
    await cola.esperar(1000);
    expect(cola.elementos().map((e) => [e.estado, e.mensaje])).toEqual([['error', 'Almacén caído'], ['listo', undefined]]);
    expect(cola.conError()).toBe(true);
    cola.reintentar(cola.elementos()[0].id);
    await cola.esperar(1000);
    expect(cola.listos()).toHaveLength(2);
  });

  it('no espera más del límite para no detener la compra', async () => {
    subir.mockReturnValueOnce(new Promise<void>(() => undefined));
    const cola = nueva();
    cola.agregar([pdf('lento.pdf')]);
    await cola.esperar(20);
    expect(cola.pendientes()).toBe(true);
    expect(cola.listos()).toEqual([]);
  });

  it('un PDF de más de 10 MB no se sube', async () => {
    const cola = nueva();
    cola.agregar([pdf('grande.pdf', new Uint8Array(10 * 1024 * 1024 + 1))]);
    await cola.esperar(1000);
    expect(cola.elementos()[0]).toMatchObject({ estado: 'error', reintentable: false });
    expect(firmar).not.toHaveBeenCalled();
  });
});

it('ajustar reduce sin deformar ni agrandar', () => {
  expect(ajustar(4000, 3000, 2400)).toEqual({ ancho: 2400, alto: 1800 });
  expect(ajustar(300, 5000, 2400)).toEqual({ ancho: 144, alto: 2400 });
  expect(ajustar(100, 50, 512)).toEqual({ ancho: 100, alto: 50 });
});
