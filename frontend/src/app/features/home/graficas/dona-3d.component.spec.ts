import { TestBed } from '@angular/core/testing';
import { Dona3dComponent } from './dona-3d.component';

it('reparte el redondeo y cubre la circunferencia completa en las quince capas', () => {
  const fixture = TestBed.createComponent(Dona3dComponent);
  fixture.componentRef.setInput(
    'rebanadas',
    ['A', 'B', 'C'].map((nombre) => ({ nombre, valor: 1 })),
  );
  fixture.detectChanges();
  const svg = fixture.nativeElement.querySelector('svg');
  expect(svg.querySelectorAll('g')).toHaveLength(15);
  const arcos = fixture.componentInstance.arcos();
  expect(arcos.map((r) => r.porcentaje)).toEqual([34, 33, 33]);
  let longitud = 0;
  for (const arco of arcos) {
    expect(arco.inicio).toBeCloseTo(-longitud, 10);
    longitud += parseFloat(arco.dash);
  }
  expect(longitud).toBeCloseTo(2 * Math.PI * 86, 10);
});
