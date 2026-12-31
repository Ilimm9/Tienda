import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AsignarImagenesComponent } from './asignar-imagenes.component';
import { ImagenesProductoService } from './imagenes-producto.service';

describe('AsignarImagenesComponent', () => {
  const item = (id: string, distintas: number) => ({ producto_id: id, producto: id, codigo: '7501', imagen_id: `i-${id}`, imagen: 'Dibujo', url: 'u', miniatura_url: 'm', distintas });
  const asignar = vi.fn(() => of({ asignadas: 1 }));

  function crear() {
    asignar.mockClear();
    TestBed.configureTestingModule({
      imports: [AsignarImagenesComponent],
      providers: [{ provide: ImagenesProductoService, useValue: { vistaPrevia: () => of({ items: [item('agua', 1), item('jarritos', 3)], sin_imagen: 2, dudosos: 1 }), asignar } }],
    });
    const fixture = TestBed.createComponent(AsignarImagenesComponent);
    fixture.componentRef.setInput('negocioId', 'n1');
    fixture.detectChanges();
    return fixture;
  }

  it('deja sin marcar los productos cuyas variantes tienen imágenes distintas', () => {
    const fixture = crear();
    const casillas = [...fixture.nativeElement.querySelectorAll('input[type=checkbox]')] as HTMLInputElement[];
    expect(casillas.map((c) => c.checked)).toEqual([true, false]);
    expect(fixture.nativeElement.textContent).toContain('Sus variantes tienen 3 imágenes');
    fixture.componentInstance.aplicar();
    expect(asignar).toHaveBeenCalledWith('n1', [{ producto_id: 'agua', imagen_id: 'i-agua' }]);
  });

  it('los asigna cuando la persona los marca', () => {
    const fixture = crear();
    fixture.componentInstance.alternarTodos();
    fixture.componentInstance.aplicar();
    expect(asignar).toHaveBeenCalledWith('n1', [{ producto_id: 'agua', imagen_id: 'i-agua' }, { producto_id: 'jarritos', imagen_id: 'i-jarritos' }]);
  });
});
