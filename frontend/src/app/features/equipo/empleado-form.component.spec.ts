import { EquipoDatos } from './equipo-datos';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';

import { environment } from '../../../environments/environment';
import { ContextoService } from '../../contexto/contexto.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { EmpleadoFormComponent } from './empleado-form.component';
import { CREAR_NUEVO } from './presentacion';

describe('EmpleadoFormComponent (alta con invitación)', () => {
  const negocioId = 'negocio-1';
  const base = `${environment.apiUrl}/negocios/${negocioId}/administracion`;
  const centro = { id: 'suc-centro', nombre: 'Sucursal Centro', codigo: 'SUC-001' };
  let fixture: ComponentFixture<EmpleadoFormComponent>;
  let component: EmpleadoFormComponent;
  let http: HttpTestingController;

  const empleado = (correo: string | null) => ({
    id: 'emp-1',
    nombre: 'Ana',
    primer_apellido: 'Ruiz',
    correo,
    puesto_id: 'p1',
    puesto: 'Cajero',
    numero_empleado: 'SC-003',
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [EmpleadoFormComponent],
      providers: [
        {
          provide: EquipoDatos,
          useValue: {
            personas: signal([{ numero_empleado: 'SC-002' }, { numero_empleado: 'SN-009' }]),
            recargar: vi.fn(),
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        {
          provide: ContextoService,
          useValue: {
            negocio: signal({ id: negocioId, sucursales: [centro] }),
            sucursal: signal(centro),
            puede: () => true,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(EmpleadoFormComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    http
      .expectOne(`${base}/puestos`)
      .flush({
        items: [{ id: 'p1', nombre: 'Cajero', rol_sugerido_id: 'rol-cajero', activo: true }],
        total: 1,
      });
    http
      .expectOne(`${base}/roles?delegables=true`)
      .flush({
        items: [{ id: 'rol-cajero', codigo: 'CAJERO', nombre: 'Cajero', activo: true }],
        total: 1,
      });
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  function llenar(correo = 'ana@correo.mx') {
    component.form.patchValue({
      nombre: 'Ana',
      primer_apellido: 'Ruiz',
      segundo_nombre: 'María',
      correo,
      puesto_id: 'p1',
      telefono: '+52 55 1234 5678',
    });
    component.formatearTelefono();
    component.generarNumero();
    void component.alElegirPuesto();
  }
  async function registrar() {
    llenar();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fin = component.submit();
    const crear = http.expectOne({ method: 'POST', url: base + '/empleados' });
    expect(crear.request.body).toMatchObject({
      puesto_id: 'p1',
      telefono: '5512345678',
      numero_empleado: 'SC-003',
      segundo_nombre: 'María',
    });
    crear.flush(empleado('ana@correo.mx'));
    await Promise.resolve();
    const asignar = http.expectOne({ method: 'POST', url: base + '/empleados/emp-1/sucursales' });
    expect(asignar.request.body).toEqual({ sucursal_id: centro.id, es_principal: true });
    asignar.flush({ items: [], total: 0 });
    await Promise.resolve();
    await Promise.resolve();
    return { fin };
  }

  it('crea, asigna la sucursal y envía la invitación con el rol sugerido', async () => {
    const exito = vi.spyOn(TestBed.inject(FeedbackService), 'exito').mockImplementation(() => {});
    const { fin } = await registrar();
    const invitar = http.expectOne(base + '/invitaciones');
    expect(invitar.request.body).toEqual({
      empleado_id: 'emp-1',
      sucursal_id: centro.id,
      rol_predeterminado_id: 'rol-cajero',
    });
    invitar.flush({ correo_enviado: true });
    await fin;
    expect(exito).toHaveBeenCalledWith(
      'Empleado guardado',
      'Le enviamos la invitación a ana@correo.mx como Cajero en Sucursal Centro.',
      'El enlace vence en 72 horas.',
    );
  });

  it('avisa del éxito parcial sin duplicar el empleado si falla la invitación', async () => {
    const error = vi.spyOn(TestBed.inject(FeedbackService), 'error').mockImplementation(() => {});
    const { fin } = await registrar();
    http.expectOne(base + '/invitaciones').flush({}, { status: 409, statusText: 'Conflict' });
    await fin;
    expect(error).toHaveBeenCalledWith('Empleado guardado, pero no se pudo enviar la invitación');
  });

  it('requiere correo, rol y sucursal solo si se pide invitación', () => {
    llenar('');
    expect(component.bloqueado()).toBe(true);
    component.form.controls.correo.setValue('ana@correo.mx');
    expect(component.bloqueado()).toBe(false);
    component.rolId.set('');
    expect(component.bloqueado()).toBe(true);
    component.rolId.set('rol-cajero');
    component.alternarSucursal(centro.id, false);
    expect(component.bloqueado()).toBe(true);
    component.invitar.set(false);
    expect(component.bloqueado()).toBe(false);
  });

  it('ofrece crear un puesto y, sin datos capturados, va directo a Puestos', async () => {
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#puesto_id');
    expect(select.options[select.options.length - 1].textContent).toContain('Crear nuevo puesto');

    component.form.controls.puesto_id.setValue(CREAR_NUEVO);
    await component.alElegirPuesto();

    expect(navegar).toHaveBeenCalledWith(['/permisos/puestos']);
    expect(component.form.controls.puesto_id.value).toBe('');
  });

  it('con datos capturados pide confirmar antes de ir a Puestos', async () => {
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const confirmar = vi
      .spyOn(TestBed.inject(FeedbackService), 'confirmDanger')
      .mockResolvedValue(false);
    component.form.controls.nombre.setValue('Ana');
    component.form.controls.nombre.markAsDirty();
    component.form.controls.puesto_id.setValue('p1');
    await component.alElegirPuesto();

    component.form.controls.puesto_id.setValue(CREAR_NUEVO);
    await component.alElegirPuesto();

    expect(confirmar).toHaveBeenCalled();
    expect(navegar).not.toHaveBeenCalled();
    expect(component.form.controls.puesto_id.value).toBe('p1');
  });

  it('el rol «Crear nuevo» lleva a Roles y permisos', () => {
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.elegirRol(CREAR_NUEVO);
    expect(navegar).toHaveBeenCalledWith(['/permisos/roles/nuevo']);
    component.elegirRol('rol-cajero');
    expect(component.rolId()).toBe('rol-cajero');
  });

  it('rechaza un teléfono que no tenga 10 dígitos', () => {
    component.form.controls.telefono.setValue('55 1234');
    expect(component.form.controls.telefono.invalid).toBe(true);
  });
});
