import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { FeedbackService } from '../../shared/feedback/feedback.service';
import { NegocioDetalle } from './negocio.models';
import { NegocioService } from './negocio.service';
import { NegocioFormComponent } from './negocio-form.component';
import { ContextoService } from '../../contexto/contexto.service';

describe('NegocioFormComponent', () => {
  const business: NegocioDetalle = {
    id: 'business-1',
    slug: 'tienda-centro',
    nombre_comercial: 'Tienda Centro',
    razon_social: null,
    rfc: null,
    telefono: null,
    correo: null,
    codigo_moneda: 'MXN',
    zona_horaria: 'America/Mexico_City',
    tipo_miembro: 'propietario',
    estado: 'activo',
    tiene_sucursales: false,
    total_sucursales: 0,
    creado_en: '2026-09-10T00:00:00Z',
    actualizado_en: '2026-09-10T00:00:00Z',
    archivado_en: null,
    direccion: null,
  };
  const service = {
    crear: vi.fn(() => of(business)),
    actualizar: vi.fn(() => of(business)),
    obtener: vi.fn(() => of(business)),
  };
  const feedback = { success: vi.fn() };
  const router = { navigate: vi.fn(() => Promise.resolve(true)) };
  const contexto = { recargar: vi.fn(() => of('listo')), puedeEn: vi.fn(() => true) };

  async function configure(negocioId: string | null): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [NegocioFormComponent],
      providers: [
        { provide: NegocioService, useValue: service },
        { provide: FeedbackService, useValue: feedback },
        { provide: Router, useValue: router },
        { provide: ContextoService, useValue: contexto },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => negocioId } } },
        },
      ],
    }).compileComponents();
  }

  beforeEach(() => vi.clearAllMocks());

  it('notifica una creación exitosa y navega al detalle', async () => {
    await configure(null);
    const component = TestBed.createComponent(NegocioFormComponent).componentInstance;
    component.form.patchValue({ nombre_comercial: 'Tienda Centro' });

    component.submit();

    expect(service.crear).toHaveBeenCalledOnce();
    expect(feedback.success).toHaveBeenCalledWith('Negocio registrado');
    // El contexto se recarga antes de abrir el negocio: de ahí salen sus permisos de propietario.
    expect(contexto.recargar).toHaveBeenCalledOnce();
    expect(router.navigate).toHaveBeenCalledWith(['/negocios', business.id]);
  });

  it('notifica una edición exitosa sin cambiar el contrato', async () => {
    await configure(business.id);
    const component = TestBed.createComponent(NegocioFormComponent).componentInstance;

    component.submit();

    expect(service.actualizar).toHaveBeenCalledWith(
      business.id,
      expect.objectContaining({ nombre_comercial: business.nombre_comercial }),
    );
    expect(feedback.success).toHaveBeenCalledWith('Cambios guardados');
  });
  it('muestra el resumen, permite editar y bloquea una dirección guardada vacía', async () => {
    await configure(business.id);
    service.obtener.mockReturnValueOnce(of({ ...business, direccion: { codigo_pais: 'MX', calle: 'Reforma' } }));
    const fixture = TestBed.createComponent(NegocioFormComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=dialog]')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Reforma');
    const editar = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(b => b.textContent.trim() === 'Editar')!;
    editar.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Quitar');
    const c = fixture.componentInstance;
    c.form.controls.calle.setValue('  ');
    c.submit();
    expect(c.error()).toBe('La dirección no puede quedar vacía');
    expect(service.actualizar).not.toHaveBeenCalled();
  });

  it('muestra «Archivar» en el pie solo al configurar un negocio activo con permiso', async () => {
    await configure(business.id);
    const fixture = TestBed.createComponent(NegocioFormComponent);
    fixture.detectChanges();
    const textos = () => Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).map(b => b.textContent.trim());
    expect(textos()).toContain('Archivar');
    contexto.puedeEn.mockReturnValue(false);
    fixture.componentInstance.negocio.set({ ...business });
    fixture.detectChanges();
    expect(textos()).not.toContain('Archivar');
    contexto.puedeEn.mockReturnValue(true);
  });
});
