import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { SeccionOcultable, VistasService } from '../../contexto/vistas.service';
import { VistasComponent } from './vistas.component';

describe('VistasComponent', () => {
  let fixture: ComponentFixture<VistasComponent>;
  let ocultas: ReturnType<typeof signal<ReadonlySet<SeccionOcultable>>>;
  let guardar: ReturnType<typeof vi.fn>;

  function crear(iniciales: SeccionOcultable[] = []): HTMLElement {
    ocultas = signal<ReadonlySet<SeccionOcultable>>(new Set(iniciales));
    guardar = vi.fn((lista: SeccionOcultable[]) => of({ secciones_ocultas: [...lista].sort(), secciones_ocultables: ['categorias', 'marcas'] }));
    TestBed.configureTestingModule({
      imports: [VistasComponent],
      providers: [
        { provide: VistasService, useValue: { asegurar: () => of(undefined), ocultas, guardar } },
        { provide: ContextoService, useValue: { negocio: signal({ id: 'n1', nombre_comercial: 'Empresa THRS' }) } },
      ],
    });
    fixture = TestBed.createComponent(VistasComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => TestBed.resetTestingModule());

  const interruptor = (root: HTMLElement, nombre: string) =>
    root.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="Mostrar ${nombre}"]`)!;
  const boton = (root: HTMLElement, texto: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent?.trim() === texto)!;

  it('empieza con lo guardado y deja fijas Productos y Unidades', () => {
    const root = crear(['marcas']);
    expect(root.textContent).toContain('Empresa THRS');
    expect(interruptor(root, 'Marcas').getAttribute('aria-checked')).toBe('false');
    expect(interruptor(root, 'Categorías').getAttribute('aria-checked')).toBe('true');
    // Productos y Unidades no tienen interruptor: muestran «Siempre visible».
    expect(root.querySelector('[aria-label="Mostrar Productos"]')).toBeNull();
    expect(root.querySelector('[aria-label="Mostrar Unidades de medida"]')).toBeNull();
    expect(root.textContent?.match(/Siempre visible/g)?.length).toBe(2);
    expect(boton(root, 'Guardar cambios').disabled).toBe(true);
  });

  it('oculta Categorías, avisa y guarda para todo el equipo', () => {
    const root = crear();
    interruptor(root, 'Categorías').click();
    fixture.detectChanges();
    expect(interruptor(root, 'Categorías').getAttribute('aria-checked')).toBe('false');
    expect(root.textContent).toContain('Se ocultan el campo, el filtro y la columna «Categoría»');
    expect(root.textContent).toContain('1 cambio sin guardar');
    boton(root, 'Guardar cambios').click();
    fixture.detectChanges();
    expect(guardar).toHaveBeenCalledWith(['categorias']);
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Cambios guardados');
    expect(root.textContent).not.toContain('cambio sin guardar');
  });

  it('descartar vuelve a lo guardado', () => {
    const root = crear(['categorias']);
    interruptor(root, 'Categorías').click();
    interruptor(root, 'Marcas').click();
    fixture.detectChanges();
    expect(root.textContent).toContain('2 cambios sin guardar');
    boton(root, 'Descartar').click();
    fixture.detectChanges();
    expect(interruptor(root, 'Categorías').getAttribute('aria-checked')).toBe('false');
    expect(interruptor(root, 'Marcas').getAttribute('aria-checked')).toBe('true');
    expect(guardar).not.toHaveBeenCalled();
  });

  it('muestra el error de la API sin perder la selección', () => {
    const root = crear();
    guardar.mockReturnValueOnce(throwError(() => ({ error: { mensaje: 'Solo el propietario puede cambiar las vistas.' } })));
    interruptor(root, 'Marcas').click();
    fixture.detectChanges();
    boton(root, 'Guardar cambios').click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Solo el propietario');
    expect(interruptor(root, 'Marcas').getAttribute('aria-checked')).toBe('false');
  });
});
