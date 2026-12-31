import { of, throwError } from 'rxjs';

import { ArchivosService, ErrorCarga, FirmaSubida } from '../../shared/archivos/archivos.service';
import { CargaCatalogo } from './carga-catalogo';
import { AnuncioImagen, CatalogoImagenesService } from './catalogo-imagenes.service';
import { ImagenPorSubir } from './leer-catalogo';

const imagen = (nombre: string): ImagenPorSubir => ({
  datos: { nombre, descripcion: '', codigos: [], contenido: null, unidad: null, envase: null, retornable: false, aprobada: false, ruta: [] },
  archivos: [512, 128, 88].map((medida) => ({ medida, archivo: new File([`${nombre}-${medida}`], 'x.webp') })),
});
const lectura = (imagenes: ImagenPorSubir[]) => ({ imagenes, incompletas: [], sinDibujo: 0, ignorados: 0 });

describe('CargaCatalogo', () => {
  const guardadas = new Set<string>();
  let aLaVez = 0;
  let maximo = 0;
  let falla = (_nombre: string) => false;
  const preparar = vi.fn((lote: AnuncioImagen[]) =>
    of({
      items: lote.map(({ nombre, archivos }) =>
        guardadas.has(nombre)
          ? { nombre, resultado: 'IGUAL', reintentable: false }
          : { nombre, resultado: 'SUBIR', reintentable: false, id: nombre, firmas: archivos.map(({ medida }) => ({ id: nombre, medida, url: nombre, tipo: 'image/webp' })) },
      ),
    }),
  );
  const confirmar = vi.fn((id: string) => {
    guardadas.add(id);
    return of({ nombre: id, resultado: 'NUEVA', reintentable: false });
  });
  const subir = vi.fn(async (firma: FirmaSubida) => {
    maximo = Math.max(maximo, ++aLaVez);
    await new Promise((seguir) => setTimeout(seguir));
    aLaVez--;
    if (firma.medida === 128 && falla(firma.id)) throw new ErrorCarga('Sin red', true);
  });
  const nueva = () => new CargaCatalogo({ preparar, confirmar } as unknown as CatalogoImagenesService, { subir } as unknown as ArchivosService);

  beforeEach(() => {
    vi.clearAllMocks();
    guardadas.clear();
    maximo = 0;
    falla = () => false;
  });

  it('un error no detiene a las demás, se reintenta y la segunda carga no duplica', async () => {
    const imagenes = Array.from({ length: 40 }, (_, i) => imagen(`img-${i}`));
    const carga = nueva();
    falla = (nombre) => nombre.endsWith('7');
    await carga.iniciar(lectura(imagenes), null);
    expect(carga.resumen().nuevas).toBe(36);
    expect(carga.reintentables()).toBe(4);
    expect(preparar.mock.calls.map(([lote]) => lote.length)).toEqual([16, 16, 8]);
    expect(maximo).toBe(5);

    falla = () => false;
    await carga.reintentar();
    expect(carga.resumen().nuevas).toBe(40);
    expect(carga.fallas()).toEqual([]);

    await carga.iniciar(lectura(imagenes), null);
    expect(carga.resumen()).toMatchObject({ nuevas: 0, iguales: 40 });
    expect(confirmar).toHaveBeenCalledTimes(40);
  });

  it('un rechazo no se ofrece para reintentar y sin servidor sí', async () => {
    preparar.mockReturnValueOnce(of({ items: [{ nombre: 'mala', resultado: 'RECHAZADA', mensaje: 'el nombre no es válido', reintentable: false }] }) as never);
    const carga = nueva();
    await carga.iniciar(lectura([imagen('mala')]), null);
    expect(carga.fallas()[0].mensaje).toBe('El nombre no es válido');
    expect(carga.reintentables()).toBe(0);
    preparar.mockReturnValueOnce(throwError(() => new Error('red')) as never);
    await carga.iniciar(lectura([imagen('buena')]), null);
    expect(carga.reintentables()).toBe(1);
    expect(carga.activa()).toBe(false);
  });
});
