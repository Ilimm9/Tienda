import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { PERMISOS } from '../../../contexto/permisos';
import { FeedbackService } from '../../../shared/feedback/feedback.service';
import { EquipoDatos, fechaCorta, horas, sinAceptar } from '../equipo-datos';
import { InvitacionResumen } from '../invitacion.models';
import { InvitacionService } from '../invitacion.service';
import { PaginadorEquipo } from '../paginador-equipo';
import { VentanaRolComponent } from '../ventana-rol.component';

@Component({
  selector: 'app-invitaciones',
  imports: [RouterLink, RouterOutlet, VentanaRolComponent, PaginadorEquipo],
  templateUrl: './invitaciones.html',
  styleUrl: '../listas-equipo.css',
})
export class Invitaciones {
  readonly datos = inject(EquipoDatos);
  private readonly servicio = inject(InvitacionService);
  private readonly feedback = inject(FeedbackService);
  readonly mostrarRol = computed(() => this.datos.contexto.puede(PERMISOS.rolVer));
  readonly corregir = computed(() => this.datos.contexto.puede(PERMISOS.empleadoGestionar));
  readonly rol = signal('');
  readonly vista = signal('pendiente');
  readonly fecha = fechaCorta;
  readonly espera = horas;
  readonly sinAceptar = sinAceptar;
  readonly etiquetas = {
    aceptada: 'Aceptada',
    cancelada: 'Cancelada',
    pendiente: 'Vigente',
    expirada: 'Vencida',
  };
  readonly vistas = computed(() =>
    [
      ['pendiente', 'Sin aceptar'],
      ['aceptada', 'Aceptadas'],
      ['cancelada', 'Canceladas'],
      ['', 'Todas'],
    ].map(([valor, texto]) => ({ valor, texto, total: this.filtrar(valor).length })),
  );
  readonly filtradas = computed(() => this.filtrar(this.vista()));
  readonly pagina = linkedSignal(() => {
    this.filtradas();
    return 1;
  });
  readonly visibles = computed(() =>
    this.filtradas().slice((this.pagina() - 1) * 10, this.pagina() * 10),
  );
  private filtrar(v: string) {
    return v === 'pendiente'
      ? this.datos.pendientes()
      : this.datos.lista().filter((i) => !v || i.estado === v);
  }
  async cancelar(i: InvitacionResumen) {
    const negocio = this.datos.negocioId();
    if (
      !negocio ||
      this.datos.enviando() ||
      !(await this.feedback.confirmDanger({
        titulo: 'Cancelar invitación de ' + (i.nombre_empleado || i.correo),
        descripcion: 'El enlace dejará de funcionar de inmediato.',
        textoConfirmar: 'Sí, cancelar',
        textoCancelar: 'Conservar',
      }))
    )
      return;
    this.datos.enviando.set(true);
    this.datos.error.set('');
    this.servicio.cancelar(negocio, i.id).subscribe({
      next: () => {
        this.datos.enviando.set(false);
        this.datos.recargar();
        this.feedback.success('Invitación cancelada');
      },
      error: (e) => {
        this.datos.enviando.set(false);
        this.datos.error.set(e.error?.mensaje || 'No fue posible cancelar la invitación.');
      },
    });
  }
}
