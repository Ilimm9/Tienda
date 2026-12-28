import { Component, computed, effect, inject, signal, untracked } from '@angular/core';

import { ContextoService } from '../../contexto/contexto.service';
import { compararCosto, pideConfirmar, precioSugerido, REGLA_INICIAL, ReglaPrecios } from '../precios/precio-sugerido';
import { PreciosService } from '../precios/precios.service';

/** Lo que se captura: los porcentajes van como texto para poder borrarlos y volver a escribir. */
interface Borrador {
  conservar: ReglaPrecios['conservar'];
  redondeo: ReglaPrecios['redondeo'];
  inicial: string;
  aviso: string;
}

const numero = (texto: string): number => (texto.trim() === '' ? NaN : Number(texto));
const enPorcentaje = (fraccion: number): string => String(Math.round(fraccion * 10000) / 100);
const enFraccion = (texto: string): number => Math.round(numero(texto) * 100) / 10000;
const valido = (texto: string): boolean => numero(texto) >= 0 && numero(texto) <= 1000;
const aBorrador = (regla: ReglaPrecios): Borrador => ({
  conservar: regla.conservar,
  redondeo: regla.redondeo,
  inicial: enPorcentaje(regla.margen_inicial),
  aviso: enPorcentaje(regla.aviso_costo),
});
const formato = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/** Configuración > Precios: cómo sugiere precios la sucursal activa. */
@Component({
  selector: 'app-configuracion-precios',
  templateUrl: './configuracion-precios.component.html',
  styleUrl: './configuracion-precios.component.css',
})
export class ConfiguracionPreciosComponent {
  private readonly precios = inject(PreciosService);
  readonly contexto = inject(ContextoService);

  readonly redondeos: readonly { valor: ReglaPrecios['redondeo']; texto: string }[] = [
    { valor: 'PESO', texto: 'Al peso' },
    { valor: 'CINCUENTA', texto: 'A 50 centavos' },
    { valor: 'NINGUNO', texto: 'Sin redondeo' },
  ];
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly guardado = signal(false);
  readonly error = signal<string | null>(null);
  private readonly guardada = signal<Borrador>(aBorrador(REGLA_INICIAL));
  readonly borrador = signal<Borrador>(aBorrador(REGLA_INICIAL));
  readonly inicialValido = computed(() => valido(this.borrador().inicial));
  readonly avisoValido = computed(() => valido(this.borrador().aviso));
  readonly conCambios = computed(() => JSON.stringify(this.borrador()) !== JSON.stringify(this.guardada()));
  readonly puedeGuardar = computed(
    () => this.conCambios() && this.inicialValido() && this.avisoValido() && !this.guardando() && !this.cargando(),
  );

  readonly ejemplo = signal({ antes: '14.55', nuevo: '15.41', precio: '18.00' });
  readonly prueba = computed(() => {
    const regla = this.regla();
    const { antes, nuevo, precio } = this.ejemplo();
    const costoAntes = numero(antes) || 0;
    const costoNuevo = numero(nuevo) || 0;
    const precioActual = numero(precio) || 0;
    const cambio = compararCosto(costoNuevo, costoAntes);
    const con = (conservar: ReglaPrecios['conservar']) => precioSugerido({ ...regla, conservar }, costoNuevo, costoAntes, precioActual);
    const sugerido = con(regla.conservar);
    const detalle = `${formato.format(Math.abs(cambio.diferencia))} (${cambio.porcentaje.toFixed(1)} %)`;
    const textos = {
      nuevo: 'Primer costo',
      igual: 'El costo se mantuvo',
      sube: `El costo subió ${detalle}`,
      baja: `El costo bajó ${detalle}`,
    };
    const ahora = formato.format(sugerido - costoNuevo);
    return {
      sugerido: formato.format(sugerido),
      pesos: formato.format(con('PESOS')),
      porcentaje: formato.format(con('PORCENTAJE')),
      tipo: cambio.tipo,
      cambio: textos[cambio.tipo],
      ganancia:
        costoAntes && precioActual
          ? `Ganancia por pieza: ${formato.format(precioActual - costoAntes)} antes, ${ahora} ahora`
          : `Ganancia por pieza: ${ahora}`,
      confirmar: pideConfirmar(cambio, regla),
    };
  });

  constructor() {
    // Cada sucursal tiene su regla: al cambiar de sucursal se vuelve a cargar.
    effect((alLimpiar) => {
      const negocio = this.contexto.negocio()?.id;
      const sucursal = this.contexto.sucursal()?.id;
      const peticion = untracked(() => this.cargar(negocio, sucursal));
      alLimpiar(() => peticion?.unsubscribe());
    });
  }

  private cargar(negocio?: string, sucursal?: string) {
    this.guardado.set(false);
    this.error.set(null);
    this.cargando.set(true);
    if (!negocio || !sucursal) return undefined;
    return this.precios.regla(negocio, sucursal).subscribe({
      next: (regla) => {
        this.fijar(regla);
        this.cargando.set(false);
      },
      error: () => this.error.set('No fue posible cargar la configuración de precios.'),
    });
  }

  private fijar(regla: ReglaPrecios): void {
    this.guardada.set(aBorrador(regla));
    this.borrador.set(aBorrador(regla));
  }

  private regla(): ReglaPrecios {
    const { conservar, redondeo, inicial, aviso } = this.borrador();
    return { conservar, redondeo, margen_inicial: enFraccion(inicial) || 0, aviso_costo: enFraccion(aviso) || 0 };
  }

  cambiar(cambios: Partial<Borrador>): void {
    this.borrador.update((actual) => ({ ...actual, ...cambios }));
    this.guardado.set(false);
  }

  probar(cambios: Partial<{ antes: string; nuevo: string; precio: string }>): void {
    this.ejemplo.update((actual) => ({ ...actual, ...cambios }));
  }

  descartar(): void {
    this.borrador.set(this.guardada());
  }

  guardar(): void {
    const negocio = this.contexto.negocio()?.id;
    const sucursal = this.contexto.sucursal()?.id;
    if (!negocio || !sucursal || !this.puedeGuardar()) return;
    this.guardando.set(true);
    this.error.set(null);
    this.precios.guardarRegla(negocio, sucursal, this.regla()).subscribe({
      next: (regla) => {
        this.guardando.set(false);
        // Si cambió la sucursal mientras se guardaba, la pantalla ya muestra otra regla.
        if (this.contexto.sucursal()?.id !== sucursal) return;
        this.fijar(regla);
        this.guardado.set(true);
      },
      error: (respuesta) => {
        this.guardando.set(false);
        this.error.set(respuesta?.error?.mensaje ?? 'No fue posible guardar la configuración de precios.');
      },
    });
  }
}
