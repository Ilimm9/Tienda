/** Convierte los archivos elegidos en imágenes por subir: tres tamaños del mismo dibujo son una sola. */

export interface ArchivoEnCarpeta {
  /** Ruta con carpetas: «catalogo/refrescos/coca-512.webp». */
  ruta: string;
  archivo: File;
}

export interface DatosImagen {
  nombre: string;
  descripcion: string;
  codigos: string[];
  contenido: number | null;
  unidad: string | null;
  envase: string | null;
  retornable: boolean;
  aprobada: boolean;
  ruta: string[];
}

export interface ImagenPorSubir {
  datos: DatosImagen;
  archivos: { medida: number; archivo: File }[];
}

export interface LecturaCatalogo {
  imagenes: ImagenPorSubir[];
  /** Dibujos que no se pueden subir y por qué. */
  incompletas: { nombre: string; mensaje: string }[];
  /** Productos de catalogo.json que todavía no tienen dibujo. */
  sinDibujo: number;
  /** Archivos que no son del catálogo. */
  ignorados: number;
}

const MEDIDAS = [512, 128, 88];
/** El archivo «-44» es el de 88 px: se muestra a 44 en pantallas de doble densidad. */
const SUFIJOS: Record<string, number> = { '512': 512, '128': 128, '88': 88, '44': 88 };
const CATALOGO_MAXIMO = 5 * 1024 * 1024;

export async function leerCatalogo(entradas: ArchivoEnCarpeta[]): Promise<LecturaCatalogo> {
  const visibles = entradas.filter(({ ruta }) => !ruta.split('/').some((parte) => parte.startsWith('.')));
  const lectura: LecturaCatalogo = { imagenes: [], incompletas: [], sinDibujo: 0, ignorados: 0 };
  const porRuta = new Map(visibles.map((entrada) => [entrada.ruta, entrada.archivo]));
  const usados = new Set<string>();
  const grupos = new Map<string, ImagenPorSubir>();

  const indice = visibles.find(({ ruta }) => ruta.split('/').pop() === 'catalogo.json');
  if (indice) {
    usados.add(indice.ruta);
    const base = indice.ruta.slice(0, -'catalogo.json'.length);
    for (const pieza of await piezasDe(indice.archivo)) {
      const archivos = Object.entries(objeto(pieza['archivos']));
      if (!archivos.length) {
        lectura.sinDibujo++;
        continue;
      }
      const datos = datosDe(pieza);
      const imagen: ImagenPorSubir = { datos, archivos: [] };
      for (const [sufijo, relativa] of archivos) {
        const ruta = base + String(relativa);
        const archivo = porRuta.get(ruta);
        if (!archivo || !SUFIJOS[sufijo]) continue;
        usados.add(ruta);
        imagen.archivos.push({ medida: SUFIJOS[sufijo], archivo });
      }
      // Elegir solo una sección no convierte en error a las demás.
      if (imagen.archivos.length) grupos.set(datos.nombre, imagen);
    }
  }

  const raiz = raizComun(visibles.map((entrada) => entrada.ruta));
  for (const { ruta, archivo } of visibles) {
    if (usados.has(ruta)) continue;
    const partes = ruta.split('/');
    const hallado = /^(?:(\d{8,14})_)?(.+)-(512|128|88|44)\.webp$/i.exec(partes.pop()!);
    if (!hallado) {
      if (!/\.md$/i.test(ruta)) lectura.ignorados++;
      continue;
    }
    const [, codigo, original, sufijo] = hallado;
    const nombre = original.toLowerCase();
    let imagen = grupos.get(nombre);
    if (!imagen) {
      imagen = { datos: { ...desdeNombre(nombre), ruta: partes.slice(raiz).map(comoCarpeta) }, archivos: [] };
      grupos.set(nombre, imagen);
    }
    if (codigo && !imagen.datos.codigos.includes(codigo)) imagen.datos.codigos.push(codigo);
    const medida = SUFIJOS[sufijo];
    if (!imagen.archivos.some((a) => a.medida === medida)) imagen.archivos.push({ medida, archivo });
  }

  for (const imagen of grupos.values()) {
    const faltan = MEDIDAS.filter((medida) => !imagen.archivos.some((a) => a.medida === medida));
    if (faltan.length) {
      lectura.incompletas.push({ nombre: imagen.datos.nombre, mensaje: `Falta el tamaño ${faltan.join(' y ')}.` });
    } else {
      lectura.imagenes.push(imagen);
    }
  }
  return lectura;
}

async function piezasDe(archivo: File): Promise<Record<string, unknown>[]> {
  if (archivo.size > CATALOGO_MAXIMO) throw new Error('catalogo.json pesa demasiado.');
  let datos: unknown;
  try {
    datos = JSON.parse(await archivo.text());
  } catch {
    throw new Error('No se pudo leer catalogo.json. Revísalo o quítalo de la carpeta.');
  }
  if (!Array.isArray(datos)) throw new Error('catalogo.json no tiene la lista de productos esperada.');
  return datos.filter((pieza): pieza is Record<string, unknown> => !!pieza && typeof pieza === 'object');
}

const objeto = (valor: unknown): Record<string, unknown> => (valor && typeof valor === 'object' ? (valor as Record<string, unknown>) : {});
const texto = (valor: unknown): string => (typeof valor === 'string' ? valor.trim() : '');

function datosDe(pieza: Record<string, unknown>): DatosImagen {
  const seccion = texto(pieza['seccion']);
  const codigos = Array.isArray(pieza['codigos']) ? pieza['codigos'].map((codigo) => String(codigo).trim()) : [];
  return {
    nombre: texto(pieza['nombre']),
    descripcion: texto(pieza['descripcion']),
    codigos: [...new Set(codigos.filter(Boolean))],
    contenido: typeof pieza['contenido'] === 'number' ? pieza['contenido'] : null,
    unidad: texto(pieza['unidad']) || null,
    envase: texto(pieza['envase']) || null,
    retornable: pieza['retornable'] === true,
    aprobada: pieza['aprobada'] === true,
    ruta: seccion ? [comoCarpeta(seccion)] : [],
  };
}

/** `marca-variante-envase-contenido[-ret]`. Lo que no se reconoce queda vacío. */
function desdeNombre(nombre: string): DatosImagen {
  const contenido = /(?:^|-)(\d+)(ml|g|kg|l)(?:-ret)?$/.exec(nombre);
  const envase = /(?:^|-)(lata|pet|vidrio)(?:-|$)/.exec(nombre);
  return {
    nombre,
    descripcion: '',
    codigos: [],
    contenido: contenido ? Number(contenido[1]) : null,
    unidad: contenido?.[2] ?? null,
    envase: envase?.[1] ?? null,
    retornable: nombre.endsWith('-ret'),
    aprobada: false,
    ruta: [],
  };
}

const comoCarpeta = (nombre: string): string => nombre.charAt(0).toLocaleUpperCase('es') + nombre.slice(1);

/** La carpeta elegida no se vuelve una sección; sus subcarpetas sí. */
function raizComun(rutas: string[]): number {
  return rutas.length && rutas.every((ruta) => ruta.includes('/') && ruta.split('/')[0] === rutas[0].split('/')[0]) ? 1 : 0;
}

/** Archivos de un `<input>`; con `webkitdirectory` traen su ruta. */
export const deEntrada = (archivos: File[]): ArchivoEnCarpeta[] => archivos.map((archivo) => ({ ruta: archivo.webkitRelativePath || archivo.name, archivo }));

/** Archivos y carpetas soltados sobre la página, con todo su contenido. */
export async function deArrastre(datos: DataTransfer): Promise<ArchivoEnCarpeta[]> {
  // Las entradas deben tomarse antes del primer `await`: después el navegador vacía `items`.
  const raices = [...datos.items].map((item) => item.webkitGetAsEntry()).filter((entrada) => entrada !== null);
  if (!raices.length) return deEntrada([...datos.files]);
  const salida: ArchivoEnCarpeta[] = [];
  const recorrer = async (entrada: FileSystemEntry): Promise<void> => {
    const ruta = entrada.fullPath.replace(/^\//, '');
    if (entrada.isFile) {
      const archivo = await new Promise<File>((resolver, rechazar) => (entrada as FileSystemFileEntry).file(resolver, rechazar));
      salida.push({ ruta, archivo });
      return;
    }
    const lector = (entrada as FileSystemDirectoryEntry).createReader();
    // Chrome entrega los archivos de 100 en 100.
    for (;;) {
      const hijas = await new Promise<FileSystemEntry[]>((resolver, rechazar) => lector.readEntries(resolver, rechazar));
      if (!hijas.length) return;
      for (const hija of hijas) await recorrer(hija);
    }
  };
  for (const raiz of raices) await recorrer(raiz);
  return salida;
}
