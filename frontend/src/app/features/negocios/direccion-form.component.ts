import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { DireccionNegocio } from './negocio.models';

export const camposDireccion = ['calle', 'numero_exterior', 'numero_interior', 'colonia', 'codigo_postal', 'municipio', 'ciudad', 'estado', 'referencias'] as const;

@Component({
  selector: 'app-direccion-form',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './direccion-form.component.html',
  styleUrl: './negocio-form.component.css',
  styles: [':host { display: flex; flex-direction: column; gap: 1.25rem; }'],
})
export class DireccionFormComponent {
  readonly grupo = input.required<FormGroup>();
  readonly titulo = input.required<string>();
  readonly existente = input<DireccionNegocio | null>(null);
  readonly abierta = model(false);
  readonly resumen = computed(() => {
    const d = this.existente();
    if (!d) return '';
    return [[d.calle, d.numero_exterior].filter(Boolean).join(' '), d.colonia, d.codigo_postal, d.ciudad].filter(Boolean).join(', ') || d.municipio || d.estado || d.referencias || d.numero_interior;
  });

  plegar(): void {
    for (const campo of camposDireccion) this.grupo().get(campo)?.disable();
    this.abierta.set(false);
  }

  abrir(): void {
    for (const campo of camposDireccion) this.grupo().get(campo)?.enable();
    this.abierta.set(true);
  }
}
