import { EquipoDatos } from './equipo-datos';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';

@Component({
  selector: 'app-equipo',
  providers: [EquipoDatos],
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './equipo.component.html',
  styles: ['router-outlet { display: none } nav { align-self: flex-start } nav a { text-decoration: none }'],
})
export class EquipoComponent {
  readonly datos = inject(EquipoDatos);
  readonly contexto = inject(ContextoService);
  readonly permisos = PERMISOS;
}
