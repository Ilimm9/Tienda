import { ArchivoEnCarpeta, leerCatalogo } from './leer-catalogo';

const archivo = (ruta: string, contenido = 'x'): ArchivoEnCarpeta => ({ ruta, archivo: new File([contenido], ruta.split('/').pop()!) });
const trio = (base: string) => ['512', '128', '44'].map((medida) => archivo(`${base}-${medida}.webp`));

describe('leerCatalogo', () => {
  it('junta los tres tamaños en una imagen con los datos de catalogo.json', async () => {
    const pieza = {
      nombre: 'coca-lata-355ml', descripcion: 'Coca lata', seccion: 'refrescos', codigos: ['7501055361540', '00075007614'], contenido: 355, unidad: 'ml', envase: 'lata', retornable: false, aprobada: true,
      archivos: { '512': 'refrescos/7501055361540_coca-lata-355ml-512.webp', '128': 'refrescos/7501055361540_coca-lata-355ml-128.webp', '44': 'refrescos/7501055361540_coca-lata-355ml-44.webp' },
    };
    const lectura = await leerCatalogo([
      archivo('catalogo/catalogo.json', JSON.stringify([pieza, { nombre: 'sin-dibujo', archivos: {} }])),
      archivo('catalogo/LEEME.md'),
      archivo('catalogo/.DS_Store'),
      archivo('catalogo/otra.png'),
      ...trio('catalogo/refrescos/7501055361540_coca-lata-355ml'),
    ]);
    expect(lectura.imagenes).toHaveLength(1);
    expect(lectura.imagenes[0].datos).toMatchObject({ codigos: ['7501055361540', '00075007614'], ruta: ['Refrescos'], aprobada: true });
    expect(lectura.imagenes[0].archivos.map((a) => a.medida).sort()).toEqual([128, 512, 88]);
    expect(lectura).toMatchObject({ sinDibujo: 1, ignorados: 1, incompletas: [] });
  });

  it('sin catalogo.json usa el nombre y las subcarpetas', async () => {
    const lectura = await leerCatalogo([...trio('mi-carpeta/bebidas/refrescos/7501055361540_fanta-naranja-vidrio-500ml-ret'), ...trio('mi-carpeta/bebidas/agua-600ml')]);
    expect(lectura.imagenes.map((i) => i.datos)).toEqual([
      { nombre: 'fanta-naranja-vidrio-500ml-ret', descripcion: '', codigos: ['7501055361540'], contenido: 500, unidad: 'ml', envase: 'vidrio', retornable: true, aprobada: false, ruta: ['Bebidas', 'Refrescos'] },
      { nombre: 'agua-600ml', descripcion: '', codigos: [], contenido: 600, unidad: 'ml', envase: null, retornable: false, aprobada: false, ruta: ['Bebidas'] },
    ]);
  });

  it('avisa qué tamaño falta y rechaza un catalogo.json dañado', async () => {
    const lectura = await leerCatalogo(trio('agua').slice(0, 2));
    expect(lectura.imagenes).toHaveLength(0);
    expect(lectura.incompletas).toEqual([{ nombre: 'agua', mensaje: 'Falta el tamaño 88.' }]);
    await expect(leerCatalogo([archivo('catalogo.json', '{')])).rejects.toThrow('catalogo.json');
  });
});
