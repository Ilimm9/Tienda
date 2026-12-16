import { TestBed } from '@angular/core/testing';
import { TendenciaComponent } from './tendencia.component';

it('dibuja la tendencia vacía plana y actualiza el punto final con los datos', () => {
  const fixture = TestBed.createComponent(TendenciaComponent);
  fixture.componentRef.setInput('tono', 'accion');
  fixture.componentRef.setInput('valores', Array(7).fill(0));
  fixture.detectChanges();
  const svg = fixture.nativeElement.querySelector('svg');
  const linea = svg.querySelector('path[fill="none"]');
  expect(svg.getAttribute('aria-hidden')).toBe('true');
  expect(linea.getAttribute('d')).toBe('M0 56 L50 56 L100 56 L150 56 L200 56 L250 56 L300 56');
  fixture.componentRef.setInput('valores', [0, 0, 0, 0, 0, 0, 3]);
  fixture.detectChanges();
  expect(linea.getAttribute('d')).toContain('L300 8');
  expect(svg.querySelector('circle').getAttribute('cy')).toBe('8');
});
