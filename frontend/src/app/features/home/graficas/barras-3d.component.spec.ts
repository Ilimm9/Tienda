import { TestBed } from '@angular/core/testing';
import { Barras3dComponent } from './barras-3d.component';

it('cambia el día presionado y la pastilla con el importe exacto', () => {
  const fixture = TestBed.createComponent(Barras3dComponent);
  const dias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((etiqueta, i) => ({
    etiqueta,
    valor: i + 0.25,
  }));
  fixture.componentRef.setInput('dias', dias);
  fixture.componentRef.setInput('tono', 'compras');
  fixture.componentRef.setInput('vacio', false);
  fixture.detectChanges();
  const botones = fixture.nativeElement.querySelectorAll('button');
  expect(botones).toHaveLength(7);
  expect(botones[6].getAttribute('aria-pressed')).toBe('true');
  botones[1].click();
  fixture.detectChanges();
  expect(botones[1].getAttribute('aria-pressed')).toBe('true');
  expect(botones[6].getAttribute('aria-pressed')).toBe('false');
  expect(fixture.nativeElement.querySelector('g text').textContent.trim()).toBe('$1.25');
  expect(fixture.nativeElement.querySelector('svg').getAttribute('aria-label')).toContain('Dom $6.25');
});
