export type EstadoImagen = 'POR_REVISAR' | 'PUBLICADA' | 'ARCHIVADA';

export interface CarpetaImagenes {
  id: string;
  nombre: string;
  padre_id: string | null;
  /** Incluye las de sus subcarpetas. */
  imagenes: number;
}

export interface ImagenCatalogo {
  id: string;
  carpeta_id: string | null;
  nombre: string;
  descripcion: string;
  codigos: string[];
  contenido: number | null;
  unidad: string | null;
  envase: string | null;
  retornable: boolean;
  estado: EstadoImagen;
  url: string;
  mediana_url: string;
  miniatura_url: string;
}

export interface PaginaImagenes {
  items: ImagenCatalogo[];
  total: number;
  pagina: number;
  por_pagina: number;
}

export interface FiltroImagenes {
  carpeta_id?: string | null;
  q?: string;
  estado?: string;
  sin_codigo?: boolean;
  pagina?: number;
}

/** Elección que se guarda con el producto. */
export interface ImagenElegida {
  origen: 'CATALOGO' | 'PROPIA';
  id: string;
  url: string;
  miniatura_url: string;
}

export interface ImagenSugerida extends ImagenElegida {
  descripcion: string;
  contenido: number | null;
  unidad: string | null;
}

export interface AsignacionImagen {
  producto_id: string;
  producto: string;
  codigo: string;
  imagen_id: string;
  imagen: string;
  url: string;
  miniatura_url: string;
  /** Imágenes distintas entre sus variantes; con más de una se propone la primera, sin marcar. */
  distintas: number;
}

export interface VistaAsignacion {
  items: AsignacionImagen[];
  sin_imagen: number;
  dudosos: number;
}

export interface CarpetaEnArbol extends CarpetaImagenes {
  nivel: number;
  /** «Bebidas › Refrescos». */
  ruta: string;
}

/** Carpetas en orden de árbol, para listas desplegables. `excluir` quita una carpeta y lo que contiene. */
export function enArbol(carpetas: CarpetaImagenes[], excluir?: string): CarpetaEnArbol[] {
  const salida: CarpetaEnArbol[] = [];
  const recorrer = (padre: string | null, nivel: number, ruta: string) => {
    const hijas = carpetas.filter((c) => c.padre_id === padre && c.id !== excluir);
    for (const carpeta of hijas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))) {
      const completa = ruta ? `${ruta} › ${carpeta.nombre}` : carpeta.nombre;
      salida.push({ ...carpeta, nivel, ruta: completa });
      recorrer(carpeta.id, nivel + 1, completa);
    }
  };
  recorrer(null, 0, '');
  return salida;
}
