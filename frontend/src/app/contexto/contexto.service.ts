import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, Observable, of, shareReplay, tap } from 'rxjs';

import { Router } from '@angular/router';
import { negocioDeRuta, nombreDeSeccion, permisosDeRuta } from './permiso.guard';

import { environment } from '../../environments/environment';
import { ContextoNegocio, ContextoOpcionesResponse, ContextoSucursal, EstadoAlta, EstadoContexto } from './contexto.models';
import { comoLista, PermisoRequerido, PERMISOS } from './permisos';

const negocioKey = 'tienda.contexto.negocio_id';
const sucursalKey = 'tienda.contexto.sucursal_id';
const altaPospuestaKey = 'tienda.alta_inicial.pospuesta';
// Al volver a la pestaña solo se revalida si pasó este tiempo desde la última consulta.
const revalidarTrasMs = 60_000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable({ providedIn: 'root' })
export class ContextoService {
  private readonly http = inject(HttpClient);
  private readonly storage = typeof localStorage === 'undefined' ? undefined : localStorage;
  readonly estado = signal<EstadoContexto>('cargando');
  readonly negocios = signal<ContextoNegocio[]>([]);
  readonly negocio = signal<ContextoNegocio | null>(null);
  readonly sucursal = signal<ContextoSucursal | null>(null);
  readonly inicializado = signal(false);
  /** Permisos efectivos en el negocio activo. */
  readonly permisos = computed(() => new Set<string>(this.negocio()?.permisos ?? []));

  // Deduplica inicializaciones concurrentes: varios guards pueden resolverse en la misma navegación.
  private enVuelo: Observable<EstadoContexto> | null = null;
  private ultimaCarga = 0;
  private readonly router = inject(Router, { optional: true });

  constructor() {
    if (typeof window === 'undefined') return;
    // Un cambio de contexto en otra pestaña nunca se adopta a ciegas: siempre revalida contra la API.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== negocioKey && event.key !== sucursalKey && event.key !== null) return;
      this.recargar().subscribe();
    };
    const revalidar = () => {
      if (document.visibilityState !== 'visible' || !this.inicializado() || this.enVuelo) return;
      // focus y visibilitychange llegan juntos y en cambios rápidos de pestaña: basta una consulta por minuto.
      if (Date.now() - this.ultimaCarga < revalidarTrasMs) return;
      const negocioAnterior = this.negocio()?.id;
      this.recargar().subscribe(() => {
        if (negocioAnterior && !this.negocios().some(negocio => negocio.id === negocioAnterior)) {
          void this.router?.navigate(['/inicio']);
          return;
        }
        let ruta = this.router?.routerState?.snapshot?.root;
        if (!ruta) return;
        while (ruta.firstChild) ruta = ruta.firstChild;
        const negocioID = negocioDeRuta(ruta);
        const permitido = permisosDeRuta(ruta).every(permiso => negocioID ? this.puedeEn(negocioID, permiso, false) : this.puede(permiso));
        if (!permitido) void this.router?.navigate(['/sin-acceso'], { queryParams: { seccion: nombreDeSeccion(ruta) }, skipLocationChange: true });
      });
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', revalidar);
    document.addEventListener('visibilitychange', revalidar);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', revalidar);
      document.removeEventListener('visibilitychange', revalidar);
    });
  }

  /** Resuelve el contexto una sola vez; reutiliza el resultado en navegaciones posteriores. */
  asegurarInicializado(): Observable<EstadoContexto> {
    if (this.inicializado() && this.estado() !== 'error') return of(this.estado());
    return this.inicializar();
  }

  inicializar(): Observable<EstadoContexto> {
    if (this.enVuelo) return this.enVuelo;
    this.estado.set('cargando');
    this.enVuelo = this.http.get<ContextoOpcionesResponse>(`${environment.apiUrl}/contexto/opciones`).pipe(
      tap(({ items }) => {
        this.ultimaCarga = Date.now();
        this.resolver(items ?? []);
      }),
      map(() => this.estado()),
      catchError(() => {
        this.limpiarSeleccion();
        this.negocios.set([]);
        this.negocio.set(null);
        this.sucursal.set(null);
        this.estado.set('error');
        return of('error' as EstadoContexto);
      }),
      tap(() => this.inicializado.set(true)),
      finalize(() => (this.enVuelo = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.enVuelo;
  }

  /** Fuerza una revalidación contra la API, por ejemplo después de mutar negocios o sucursales. */
  recargar(): Observable<EstadoContexto> {
    this.inicializado.set(false);
    return this.inicializar();
  }

  /**
   * Alta inicial pendiente, calculada con lo que ya trae el contexto:
   * sin negocios falta la empresa; con negocio propio y sin sucursales falta la sucursal;
   * un invitado sin sucursal asignada no puede resolverlo y debe pedir una asignación.
   */
  readonly estadoAlta = computed<EstadoAlta>(() => {
    const estado = this.estado();
    if (estado === 'cargando' || estado === 'error') return 'listo';
    if (!this.negocios().length) return 'requiere_empresa';
    const negocio = this.negocio();
    if (!negocio || negocio.sucursales.length) return 'listo';
    return negocio.tipo_miembro === 'propietario' || this.puede(PERMISOS.negocioEditar) ? 'requiere_sucursal' : 'sin_asignacion';
  });
  /** «Hacerlo después» vale para esta sesión del navegador: en el siguiente inicio vuelve a ofrecerse. */
  readonly altaPospuesta = signal(this.leerAltaPospuesta());

  /**
   * Registra negocios una cuenta sin negocios o quien ya es propietario de alguno.
   * Quien solo fue invitado a un equipo opera el negocio de otro y no ve esa opción.
   */
  readonly puedeCrearNegocio = computed(() => {
    const negocios = this.negocios();
    return !negocios.length || negocios.some((item) => item.tipo_miembro === 'propietario');
  });
  /** La sección Negocios aparece si puede registrar uno o si algún rol suyo incluye `negocios.ver`. */
  readonly puedeVerNegocios = computed(
    () => this.puedeCrearNegocio() || this.negocios().some((item) => item.permisos.includes(PERMISOS.negocioVer)),
  );

  /** Indica si el negocio activo otorga todos los permisos pedidos. Sin permisos pedidos, siempre permite. */
  puede(requerido: PermisoRequerido | null | undefined): boolean {
    const otorgados = this.permisos();
    return comoLista(requerido).every((codigo) => otorgados.has(codigo));
  }

  /** Basta con uno de los permisos indicados. */
  puedeAlguno(...codigos: PermisoRequerido[]): boolean {
    return codigos.some((codigo) => this.puede(codigo));
  }

  /**
   * Igual que `puede`, pero sobre un negocio concreto (listas y pantallas `/negocios/:negocioId`).
   * El contexto solo conoce negocios activos: para uno archivado decide `siDesconocido`.
   */
  puedeEn(negocioId: string, requerido: PermisoRequerido, siDesconocido = false): boolean {
    const negocio = this.negocios().find((item) => item.id === negocioId);
    if (!negocio) return siDesconocido;
    return comoLista(requerido).every((codigo) => negocio.permisos.includes(codigo));
  }

  posponerAlta(): void {
    this.altaPospuesta.set(true);
    try {
      sessionStorage.setItem(altaPospuestaKey, '1');
    } catch {
      // Sin sessionStorage la marca vive solo en memoria.
    }
  }

  private leerAltaPospuesta(): boolean {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(altaPospuestaKey) === '1';
    } catch {
      return false;
    }
  }

  seleccionarNegocio(id: string): void {
    const negocio = this.negocios().find((item) => item.id === id);
    if (!negocio) return;
    this.aplicar(negocio, this.sucursalPreferida(negocio, null));
  }

  seleccionarSucursal(id: string): void {
    const negocio = this.negocio();
    const sucursal = negocio?.sucursales.find((item) => item.id === id) ?? null;
    if (!negocio || !sucursal) return;
    this.aplicar(negocio, sucursal);
  }

  limpiar(): void {
    this.altaPospuesta.set(false);
    try {
      sessionStorage.removeItem(altaPospuestaKey);
    } catch {
      // Sin sessionStorage no hay nada que limpiar.
    }
    this.limpiarSeleccion();
    this.negocios.set([]);
    this.negocio.set(null);
    this.sucursal.set(null);
    this.inicializado.set(false);
    this.estado.set('requiere_negocio');
  }

  private resolver(items: ContextoNegocio[]): void {
    this.negocios.set(items);
    if (!items.length) {
      this.limpiarSeleccion();
      this.negocio.set(null);
      this.sucursal.set(null);
      this.estado.set('requiere_negocio');
      return;
    }
    const guardado = this.leer(negocioKey);
    const negocio = items.find((item) => item.id === guardado) ?? (items.length === 1 ? items[0] : null);
    if (!negocio) {
      this.limpiarSeleccion();
      this.negocio.set(null);
      this.sucursal.set(null);
      this.estado.set('requiere_negocio');
      return;
    }
    this.aplicar(negocio, this.sucursalPreferida(negocio, this.leer(sucursalKey)));
  }

  /** Conserva la sucursal guardada solo si sigue perteneciendo al negocio; si no, cae en la principal. */
  private sucursalPreferida(negocio: ContextoNegocio, guardada: string | null): ContextoSucursal | null {
    return (
      negocio.sucursales.find((item) => item.id === guardada)
      ?? negocio.sucursales.find((item) => item.es_principal)
      ?? negocio.sucursales[0]
      ?? null
    );
  }

  private aplicar(negocio: ContextoNegocio, sucursal: ContextoSucursal | null): void {
    this.negocio.set(negocio);
    this.sucursal.set(sucursal);
    this.storage?.setItem(negocioKey, negocio.id);
    if (sucursal) this.storage?.setItem(sucursalKey, sucursal.id);
    else this.storage?.removeItem(sucursalKey);
    this.estado.set(sucursal ? 'listo' : 'sin_sucursal');
  }

  private leer(key: string): string | null {
    let value: string | null = null;
    try {
      value = this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
    return value && uuidPattern.test(value) ? value : null;
  }

  private limpiarSeleccion(): void {
    try {
      this.storage?.removeItem(negocioKey);
      this.storage?.removeItem(sucursalKey);
    } catch {
      // localStorage no disponible: el contexto sigue siendo válido solo en memoria.
    }
  }
}
