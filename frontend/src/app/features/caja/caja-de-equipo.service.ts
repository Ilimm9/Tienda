import { Injectable, signal } from '@angular/core';

const CLAVE_IMPRIMIR = 'tienda.caja.imprimir-al-cobrar';

/** Preferencias de este equipo, no de la persona: qué caja tiene enfrente y si imprime al cobrar. */
@Injectable({ providedIn: 'root' })
export class CajaDeEquipoService {
  readonly imprimirAlCobrar = signal(leer(CLAVE_IMPRIMIR) === 'si');

  cambiarImprimir(activado: boolean): void {
    this.imprimirAlCobrar.set(activado);
    guardar(CLAVE_IMPRIMIR, activado ? 'si' : 'no');
  }

  cajaElegida(sucursalId: string): string | null {
    return leer(`tienda.caja.elegida.${sucursalId}`);
  }

  recordarCaja(sucursalId: string, cajaId: string): void {
    guardar(`tienda.caja.elegida.${sucursalId}`, cajaId);
  }
}

// Sin almacenamiento la preferencia dura mientras la pantalla esté abierta.
function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function guardar(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    return;
  }
}
