import '@angular/common/locales/global/es-MX';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FiltroPeriodo, PeriodoComponent } from './periodo.component';

describe('PeriodoComponent', () => {
  let fixture: ComponentFixture<PeriodoComponent>;
  let emitidos: FiltroPeriodo[];
  const dia = (numero: number) => new Date(2025, 11, numero);
  const botones = () => Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];

  beforeEach(() => {
    fixture = TestBed.createComponent(PeriodoComponent);
    emitidos = [];
    fixture.componentInstance.cambio.subscribe((filtro) => emitidos.push(filtro));
    fixture.detectChanges();
  });

  it('no consulta hasta tener el rango completo y lo muestra en el mismo botón', () => {
    const c = fixture.componentInstance;
    c.alElegirFechas([dia(10), null]);
    expect(emitidos).toEqual([]);
    expect(c.faltaFinal()).toBe(true);
    expect(c.elegido()).toBe('hoy');
    c.alElegirFechas([dia(10), dia(12)]);
    fixture.detectChanges();
    expect(emitidos).toEqual([{ desde: '2025-12-10', hasta: '2025-12-12' }]);
    expect(botones()).toHaveLength(4);
    expect(botones()[3].textContent).toMatch(/10.*12.*dic.*2025/);
    expect(botones()[3].getAttribute('aria-pressed')).toBe('true');
  });

  it('acepta un solo día', () => {
    fixture.componentInstance.alElegirFechas([dia(1), dia(1)]);
    expect(emitidos).toEqual([{ desde: '2025-12-01', hasta: '2025-12-01' }]);
  });

  it('al cerrar a medias conserva el rango aplicado', () => {
    const c = fixture.componentInstance;
    c.alElegirFechas([dia(10), dia(12)]);
    c.alElegirFechas([dia(20), null]);
    c.alCerrar();
    expect(c.fechas()).toEqual([dia(10), dia(12)]);
    expect(emitidos).toHaveLength(1);
  });

  it('volver a Hoy olvida el rango', () => {
    fixture.componentInstance.alElegirFechas([dia(10), dia(12)]);
    botones()[0].click();
    fixture.detectChanges();
    expect(emitidos.at(-1)).toEqual({ periodo: 'hoy' });
    expect(botones()[3].textContent).toContain('Fechas');
    expect(fixture.componentInstance.fechas()).toBeNull();
  });
});
