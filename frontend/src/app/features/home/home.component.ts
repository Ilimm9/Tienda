import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { PuedeDirective } from '../../contexto/puede.directive';
import { AvisoEspacioComponent } from '../alta-inicial/aviso-espacio.component';
import { AuthService } from '../auth/auth.service';
import { saludo } from './tablero-calculos';
import { TableroAdministradorComponent } from './tablero-administrador.component';
import { TableroVendedorComponent } from './tablero-vendedor.component';
import { PeriodoTablero } from './tablero.models';

const ZONA = 'America/Mexico_City';

@Component({
  selector: 'app-home',
  imports: [EncabezadoComponent, AvisoEspacioComponent, RouterLink, PuedeDirective, TableroAdministradorComponent, TableroVendedorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent {
  readonly contexto = inject(ContextoService);
  private readonly usuario = inject(AuthService).currentUser;
  readonly alta = this.contexto.estadoAlta;
  readonly P = PERMISOS;
  readonly periodos: readonly { valor: PeriodoTablero; texto: string }[] = [
    { valor: 'hoy', texto: 'Hoy' },
    { valor: '7', texto: '7 días' },
    { valor: '30', texto: '30 días' },
  ];
  readonly periodo = signal<PeriodoTablero>('hoy');

  readonly nombre = computed(() => this.usuario()?.nombres?.trim() || this.contexto.negocio()?.nombre_comercial);
  private readonly ahora = new Date();
  readonly titulo = computed(() => {
    const hora = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: ZONA }).format(this.ahora));
    return saludo(hora) + (this.nombre() ? `, ${this.nombre()}` : '');
  });
  readonly fecha = computed(() => {
    const texto = this.ahora.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONA });
    const sucursal = this.contexto.sucursal()?.nombre;
    return texto.charAt(0).toUpperCase() + texto.slice(1) + (sucursal ? ` · ${sucursal}` : '');
  });

  /** El tablero se elige por permiso: quien ve las ventas de todos administra; quien solo cobra, vende. */
  readonly tablero = computed(() => {
    if (this.alta() !== 'listo' || !this.contexto.negocio() || !this.contexto.sucursal()) return null;
    if (this.contexto.puede(PERMISOS.ventaVer)) return 'administrador';
    if (this.contexto.puede(PERMISOS.ventaRegistrar)) return 'vendedor';
    return null;
  });
}
