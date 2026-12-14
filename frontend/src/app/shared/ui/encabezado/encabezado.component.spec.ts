import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EncabezadoComponent } from './encabezado.component';

@Component({
  imports: [EncabezadoComponent],
  template: `
    <app-encabezado titulo="Compras" contexto="Matriz">
      @if (permitido()) {
        <button acciones (click)="descargar()">Descargar Excel</button>
      }
    </app-encabezado>
  `,
})
class ListaPrueba {
  readonly permitido = signal(true);
  readonly descargar = vi.fn();
}

describe('EncabezadoComponent', () => {
  it('proyecta la acción con su evento y oculta el grupo cuando se retira', () => {
    const fixture = TestBed.createComponent(ListaPrueba);
    fixture.detectChanges();
    const grupo = fixture.nativeElement.querySelector('.st-encabezado__acciones') as HTMLElement;
    grupo.querySelector('button')!.click();
    expect(fixture.componentInstance.descargar).toHaveBeenCalledOnce();
    expect(fixture.nativeElement.querySelector('.st-encabezado__contexto').textContent).toBe('Matriz');

    fixture.componentInstance.permitido.set(false);
    fixture.detectChanges();
    expect(grupo.matches(':empty')).toBe(true);
  });

  it('muestra un solo h1 de tamaño normal sin contexto, regreso ni acciones', () => {
    const fixture = TestBed.createComponent(EncabezadoComponent);
    fixture.componentRef.setInput('titulo', 'Mi cuenta');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelector('h1')?.textContent).toBe('Mi cuenta');
    expect(el.querySelector('.st-encabezado__titulo--chico, .st-encabezado__contexto, a')).toBeNull();
    expect(el.querySelector('.st-encabezado__acciones:empty')).toBeTruthy();
  });

  it('muestra el regreso y el título chico en el formulario', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(EncabezadoComponent);
    fixture.componentRef.setInput('titulo', 'Nueva compra');
    fixture.componentRef.setInput('tamano', 'chico');
    fixture.componentRef.setInput('regreso', { ruta: '/compras', texto: 'Compras' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/compras');
    expect(el.querySelector('a')?.textContent).toContain('Compras');
    expect(el.querySelector('h1.st-encabezado__titulo--chico')?.textContent).toBe('Nueva compra');
  });
});
