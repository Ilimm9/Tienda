import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { AuthService } from '../../features/auth/auth.service';
import { CambiosPendientesService } from '../../contexto/cambios-pendientes.service';
import { ContextoService } from '../../contexto/contexto.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { BreadcrumbsComponent } from '../breadcrumbs/breadcrumbs.component';
import { LayoutStateService } from '../layout-state.service';
import { inicialesUsuario, nombreCorto } from '../../features/cuenta/nombre-usuario';
import { SelectorContextoComponent } from './selector-contexto.component';

@Component({
  selector: 'app-topbar',
  imports: [BreadcrumbsComponent, RouterLink, SelectorContextoComponent],
  templateUrl: './topbar.component.html',
  styleUrl: './topbar.component.css',
})
export class TopbarComponent {
  readonly auth = inject(AuthService);
  readonly contexto = inject(ContextoService);
  readonly layout = inject(LayoutStateService);
  private readonly feedback = inject(FeedbackService);
  private readonly cambiosPendientes = inject(CambiosPendientesService);
  private readonly router = inject(Router);

  readonly accountOpen = signal(false);
  readonly notificationsOpen = signal(false);
  readonly contextOpen = signal(false);
  /** "Nombre Apellido" de la sesión; vacío si el usuario no tiene perfil. */
  readonly nombre = computed(() => nombreCorto(this.auth.currentUser()));
  readonly iniciales = computed(() => inicialesUsuario(this.auth.currentUser()));
  /** Con una sola empresa y una sola sucursal no hay nada que elegir. */
  readonly puedeCambiarContexto = computed(
    () => this.contexto.negocios().length > 1 || (this.contexto.negocio()?.sucursales.length ?? 0) !== 1,
  );

  toggleAccount(): void {
    this.notificationsOpen.set(false);
    this.contextOpen.set(false);
    this.accountOpen.update((open) => !open);
  }

  toggleNotifications(): void {
    this.accountOpen.set(false);
    this.contextOpen.set(false);
    this.notificationsOpen.update((open) => !open);
  }

  logout(): void {
    this.accountOpen.set(false);
    this.auth.logout().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => void this.router.navigate(['/login']),
    });
    this.contexto.limpiar();
  }

  abrirContexto(): void {
    if (!this.puedeCambiarContexto()) return;
    this.accountOpen.set(false);
    this.notificationsOpen.set(false);
    this.contextOpen.set(true);
  }

  async cambiarNegocio(id: string): Promise<void> {
    if (id === this.contexto.negocio()?.id) {
      this.contextOpen.set(false);
      return;
    }
    if (!(await this.confirmarDescartarCambios())) return;
    this.contexto.seleccionarNegocio(id);
    const negocio = this.contexto.negocio();
    // Si la empresa nueva tiene varias sucursales, el modal sigue abierto para elegir una.
    if ((negocio?.sucursales.length ?? 0) <= 1) this.contextOpen.set(false);
    if (negocio) this.feedback.info('Negocio activo', negocio.nombre_comercial);
    // Se navega a inicio para no conservar vistas cargadas con el negocio anterior.
    void this.router.navigate(['/inicio']);
  }

  async cambiarSucursal(id: string): Promise<void> {
    if (id === this.contexto.sucursal()?.id) {
      this.contextOpen.set(false);
      return;
    }
    if (!(await this.confirmarDescartarCambios())) return;
    this.contexto.seleccionarSucursal(id);
    this.contextOpen.set(false);
    // No conservar formularios ni inventario de la sucursal anterior.
    void this.router.navigate(['/inicio']);
  }

  /** Solicita confirmación una sola vez cuando algún componente declara trabajo sin guardar. */
  private async confirmarDescartarCambios(): Promise<boolean> {
    if (!this.cambiosPendientes.hayPendientes()) return true;
    return this.feedback.confirmDanger({
      titulo: 'Tienes cambios sin guardar',
      descripcion: 'Si cambias de contexto se perderán los datos que capturaste.',
      textoConfirmar: 'Sí, descartar',
      textoCancelar: 'Seguir editando',
    });
  }

  @HostListener('document:keydown.escape')
  closeMenus(): void {
    this.accountOpen.set(false);
    this.notificationsOpen.set(false);
    this.contextOpen.set(false);
  }
}
