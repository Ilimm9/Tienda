import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

import { PERMISOS } from '../../contexto/permisos';
import { ComprasService } from '../../features/compras/compras.service';
import { PreciosService } from '../../features/precios/precios.service';
import { LayoutStateService } from '../layout-state.service';
import { ContextoService } from '../../contexto/contexto.service';
import { PuedeDirective } from '../../contexto/puede.directive';
import { VistasService } from '../../contexto/vistas.service';
import { filtrarNavegacion, NAVIGATION_ITEMS, NavigationItem } from '../navigation.config';

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, PuedeDirective],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.css',
})
export class SidebarComponent {
  readonly P = PERMISOS;
  readonly layout = inject(LayoutStateService);
  private readonly router = inject(Router);
  private readonly expandedGroups = signal(new Set<string>());

  private readonly contexto = inject(ContextoService);
  private readonly vistas = inject(VistasService);

  private readonly compras = inject(ComprasService);
  private readonly precios = inject(PreciosService);
  readonly pendientes = rxResource({
    params: () => {
      const negocio = this.contexto.negocio()?.id;
      const sucursal = this.contexto.sucursal()?.id;
      if (!negocio || !sucursal || !this.contexto.puede(PERMISOS.precioVer)) return undefined;
      return { negocio, sucursal, compras: this.compras.revisionPendientes(), precios: this.precios.revisionPendientes() };
    },
    stream: ({ params }) => this.precios.pending(params.negocio, params.sucursal).pipe(map(respuesta => respuesta.items.length)),
  });

  /**
   * El menú refleja los permisos y las vistas del negocio activo; cambia al cambiar de negocio,
   * recargar el contexto o guardar Configuración > Vistas.
   */
  readonly navigationItems = computed(() =>
    filtrarNavegacion(
      NAVIGATION_ITEMS,
      (item) =>
        this.contexto.puede(item.permiso) &&
        (!item.algunPermiso || item.algunPermiso.some((codigo) => this.contexto.puede(codigo))) &&
        (item.acceso !== 'ver-negocios' || this.contexto.puedeVerNegocios()) &&
        (!item.soloPropietario ||
          this.contexto.negocio()?.tipo_miembro === 'propietario' ||
          (!!item.oPermiso && this.contexto.puede(item.oPermiso))) &&
        this.vistas.visible(item.vista),
    ),
  );

  /**
   * Cada elemento visible con el título de bloque que le toca. El título sale una vez, sobre el
   * primer elemento visible de su bloque, aunque el que lo declara esté oculto por permisos.
   */
  readonly bloques = computed(() => {
    let actual = '';
    const grupoDe = new Map<string, string>();
    for (const item of NAVIGATION_ITEMS) {
      actual = item.grupo ?? actual;
      grupoDe.set(item.label, actual);
    }
    let anterior = '';
    return this.navigationItems().map((item) => {
      const grupo = grupoDe.get(item.label) ?? '';
      const encabezado = grupo !== anterior ? grupo : null;
      anterior = grupo;
      return { item, encabezado };
    });
  });

  isGroupExpanded(item: NavigationItem): boolean {
    return this.isGroupActive(item) || this.expandedGroups().has(item.label);
  }

  isGroupActive(item: NavigationItem): boolean {
    return item.children?.some((child) => this.isRouteActive(child.route)) ?? false;
  }

  toggleGroup(item: NavigationItem): void {
    if (this.layout.sidebarCollapsed() && !this.layout.isMobile()) {
      this.layout.toggleNavigation();
    }

    this.expandedGroups.update((current) => {
      const next = new Set(current);
      next.has(item.label) ? next.delete(item.label) : next.add(item.label);
      return next;
    });
  }

  closeAfterNavigation(): void {
    this.layout.closeMobileMenu();
  }

  private isRouteActive(route?: string): boolean {
    if (!route) return false;
    const currentPath = this.router.url.split(/[?#]/, 1)[0];
    return currentPath === route || currentPath.startsWith(`${route}/`);
  }
}
