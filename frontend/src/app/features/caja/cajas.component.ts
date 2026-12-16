import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ContextoService } from '../../contexto/contexto.service';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { recibidoEnCentavos } from '../ventas/venta-calculos';
import { Caja, PersonaCaja } from './caja.models';
import { CajaService } from './caja.service';

const formatoDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

interface Formulario {
  id: string | null;
  sucursalId: string;
  nombre: string;
  fondo: string;
  activa: boolean;
  abierta: boolean;
  usuarios: ReadonlySet<string>;
}

/** Cuántas cajas hay en cada sucursal y quién usa cada una. */
@Component({
  selector: 'app-cajas',
  standalone: true,
  imports: [EncabezadoComponent, ModalComponent],
  templateUrl: './cajas.component.html',
  styleUrl: './caja.css',
})
export class CajasComponent {
  private readonly service = inject(CajaService);
  private readonly contexto = inject(ContextoService);

  readonly sucursales = computed(() => this.contexto.negocio()?.sucursales ?? []);
  readonly cajas = signal<Caja[] | null>(null);
  readonly personas = signal<PersonaCaja[]>([]);
  readonly error = signal<string | null>(null);
  readonly formulario = signal<Formulario | null>(null);
  readonly guardando = signal(false);
  readonly errorGuardar = signal<string | null>(null);
  readonly valido = computed(() => {
    const f = this.formulario();
    return !!f && !!f.nombre.trim() && !!f.sucursalId && (!f.fondo.trim() || recibidoEnCentavos(f.fondo) !== null);
  });

  constructor() {
    effect(() => {
      if (this.contexto.negocio()) untracked(() => this.cargar());
    });
  }

  cargar(): void {
    const negocio = this.contexto.negocio()?.id;
    if (!negocio) return;
    this.error.set(null);
    this.service.cajas(negocio).subscribe({
      next: ({ items, personas }) => {
        this.cajas.set(items);
        this.personas.set(personas);
      },
      error: () => this.error.set('No fue posible cargar las cajas. Intenta de nuevo.'),
    });
  }

  nueva(): void {
    this.errorGuardar.set(null);
    this.formulario.set({
      id: null,
      sucursalId: this.contexto.sucursal()?.id ?? this.sucursales()[0]?.id ?? '',
      nombre: `Caja ${(this.cajas()?.length ?? 0) + 1}`,
      fondo: '',
      activa: true,
      abierta: false,
      usuarios: new Set(),
    });
  }

  editar(caja: Caja): void {
    this.errorGuardar.set(null);
    this.formulario.set({
      id: caja.id,
      sucursalId: caja.sucursal_id,
      nombre: caja.nombre,
      fondo: caja.fondo_sugerido ? caja.fondo_sugerido.toFixed(2) : '',
      activa: caja.activa,
      abierta: caja.abierta,
      usuarios: new Set(caja.usuarios),
    });
  }

  cambiar(cambios: Partial<Formulario>): void {
    this.formulario.update((actual) => actual && { ...actual, ...cambios });
  }

  alternarPersona(id: string): void {
    const usuarios = new Set(this.formulario()?.usuarios);
    if (!usuarios.delete(id)) usuarios.add(id);
    this.cambiar({ usuarios });
  }

  guardar(): void {
    const negocio = this.contexto.negocio()?.id;
    const f = this.formulario();
    if (!negocio || !f || !this.valido() || this.guardando()) return;
    this.guardando.set(true);
    this.errorGuardar.set(null);
    // Quien ya no pertenece al negocio no aparece en la lista: se retira al guardar.
    const vigentes = new Set(this.personas().map((persona) => persona.id));
    const datos = {
      nombre: f.nombre,
      fondo_sugerido: ((recibidoEnCentavos(f.fondo) ?? 0) / 100).toFixed(2),
      usuarios: [...f.usuarios].filter((id) => vigentes.has(id)),
    };
    const peticion = f.id
      ? this.service.actualizar(negocio, f.id, { ...datos, activa: f.activa })
      : this.service.crear(negocio, { ...datos, sucursal_id: f.sucursalId });
    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.formulario.set(null);
        this.cargar();
      },
      error: (respuesta: HttpErrorResponse) => {
        this.guardando.set(false);
        this.errorGuardar.set(respuesta.error?.mensaje ?? 'No fue posible guardar la caja. Intenta de nuevo.');
      },
    });
  }

  nombreSucursal(id: string): string {
    return this.sucursales().find((sucursal) => sucursal.id === id)?.nombre ?? '—';
  }

  nombresPersonas(caja: Caja): string {
    if (!caja.usuarios.length) return 'Todas las de la sucursal';
    return caja.usuarios
      .map((id) => this.personas().find((persona) => persona.id === id)?.nombre ?? 'Ya no está en el negocio')
      .join(', ');
  }

  dinero(pesos: number): string {
    return formatoDinero.format(pesos);
  }
}
