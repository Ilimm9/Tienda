import { ErrorCarga } from './archivos.service';

const MB = 1024 * 1024;
export const FOTO_TICKET_ORIGINAL = 30 * MB;
export const FOTO_PRODUCTO_ORIGINAL = 15 * MB;
export const PDF_MAXIMO = 10 * MB;
const TICKET_LADO = 2400;
const TICKET_MAXIMO = 3 * MB;
/** Los tres tamaños que Stockion guarda de cada producto; suman mucho menos de 1 MB. */
export const MEDIDAS_PRODUCTO = [512, 128, 88] as const;
const PRODUCTO_MAXIMO: Record<number, number> = { 512: 700 * 1024, 128: 200 * 1024, 88: 100 * 1024 };

/** Tamaño final sin agrandar ni deformar. */
export function ajustar(ancho: number, alto: number, lado: number): { ancho: number; alto: number } {
  const escala = Math.min(1, lado / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

export const esPdf = (archivo: File): boolean => archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);

/** Un ticket llega como PDF, que va tal cual, o como foto, que se reduce y pierde ubicación y datos de la cámara. */
export async function prepararTicket(archivo: File): Promise<Blob> {
  if (esPdf(archivo)) {
    if (archivo.size > PDF_MAXIMO) throw new ErrorCarga('El PDF pesa más de 10 MB.');
    if (!archivo.size) throw new ErrorCarga('El archivo está vacío.');
    return new Blob([archivo], { type: 'application/pdf' });
  }
  const { origen, ancho, alto, soltar } = await abrir(archivo, FOTO_TICKET_ORIGINAL, '30 MB');
  try {
    const lienzo = dibujar(origen, ajustar(ancho, alto, TICKET_LADO), true);
    return await comprimir(lienzo, 'image/jpeg', TICKET_MAXIMO, 0.86);
  } finally {
    soltar();
  }
}

export interface FotoReducida {
  medida: number;
  contenido: Blob;
}

/** Reduce la foto propia a los tres tamaños. Safari no produce WebP: ahí se usa JPEG con fondo blanco. */
export async function prepararFotoProducto(archivo: File): Promise<FotoReducida[]> {
  const { origen, ancho, alto, soltar } = await abrir(archivo, FOTO_PRODUCTO_ORIGINAL, '15 MB');
  try {
    const grande = dibujar(origen, ajustar(ancho, alto, MEDIDAS_PRODUCTO[0]), false);
    const tipo = (await aBlob(grande, 'image/webp', 0.86)).type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const fotos: FotoReducida[] = [];
    for (const medida of MEDIDAS_PRODUCTO) {
      // Las pequeñas salen de la de 512: reducir de golpe una foto enorme la deja con bordes dentados.
      const lienzo = dibujar(grande, ajustar(grande.width, grande.height, medida), tipo === 'image/jpeg');
      fotos.push({ medida, contenido: await comprimir(lienzo, tipo, PRODUCTO_MAXIMO[medida], 0.86) });
    }
    return fotos;
  } finally {
    soltar();
  }
}

interface Abierta {
  origen: CanvasImageSource;
  ancho: number;
  alto: number;
  soltar: () => void;
}

async function abrir(archivo: File, maximo: number, texto: string): Promise<Abierta> {
  if (!archivo.size) throw new ErrorCarga('El archivo está vacío.');
  if (archivo.size > maximo) throw new ErrorCarga(`La foto pesa más de ${texto}.`);
  if (/svg/i.test(archivo.type) || /\.svg$/i.test(archivo.name)) throw new ErrorCarga('Usa una foto JPG, PNG o WebP.');
  try {
    const mapa = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
    return { origen: mapa, ancho: mapa.width, alto: mapa.height, soltar: () => mapa.close() };
  } catch {
    return abrirConEtiqueta(archivo);
  }
}

/** Algunos navegadores leen HEIC en una etiqueta `img` aunque no en `createImageBitmap`. */
async function abrirConEtiqueta(archivo: File): Promise<Abierta> {
  const url = URL.createObjectURL(archivo);
  const imagen = new Image();
  imagen.src = url;
  try {
    await imagen.decode();
  } catch {
    URL.revokeObjectURL(url);
    const heic = /hei[cf]/i.test(archivo.type) || /\.hei[cf]$/i.test(archivo.name);
    throw new ErrorCarga(heic ? 'Este navegador no puede leer fotos HEIC. Usa JPG o PNG.' : 'No pudimos leer la foto. Usa JPG, PNG o WebP.');
  }
  return { origen: imagen, ancho: imagen.naturalWidth, alto: imagen.naturalHeight, soltar: () => URL.revokeObjectURL(url) };
}

function dibujar(origen: CanvasImageSource, medidas: { ancho: number; alto: number }, fondoBlanco: boolean): HTMLCanvasElement {
  const lienzo = document.createElement('canvas');
  lienzo.width = medidas.ancho;
  lienzo.height = medidas.alto;
  const contexto = lienzo.getContext('2d');
  if (!contexto) throw new ErrorCarga('El navegador no pudo preparar la foto.');
  if (fondoBlanco) {
    contexto.fillStyle = '#fff';
    contexto.fillRect(0, 0, lienzo.width, lienzo.height);
  }
  contexto.imageSmoothingQuality = 'high';
  contexto.drawImage(origen, 0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

function aBlob(lienzo: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob> {
  return new Promise((resolver, rechazar) =>
    lienzo.toBlob((blob) => (blob ? resolver(blob) : rechazar(new ErrorCarga('El navegador no pudo preparar la foto.'))), tipo, calidad),
  );
}

async function comprimir(lienzo: HTMLCanvasElement, tipo: string, maximo: number, calidad: number): Promise<Blob> {
  for (let actual = calidad; ; actual -= 0.12) {
    const blob = await aBlob(lienzo, tipo, actual);
    if (blob.size <= maximo) return blob;
    if (actual < 0.4) throw new ErrorCarga('No pudimos reducir la foto lo suficiente. Prueba con otra.');
  }
}
