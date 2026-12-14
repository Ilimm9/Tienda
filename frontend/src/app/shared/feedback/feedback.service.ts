import { Injectable } from '@angular/core';
import { toast } from 'ngx-sonner';
import Swal from 'sweetalert2/dist/sweetalert2.esm.js';

export interface DangerConfirmationOptions {
  titulo: string;
  descripcion: string;
  textoConfirmar: string;
  textoCancelar?: string;
  /** `peligro` (guinda) para borrar, archivar o descartar; `neutro` (verde) para seguir a otra pantalla o autorizar. */
  tono?: 'peligro' | 'neutro';
}

@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private readonly dialogo = Swal.mixin({
    buttonsStyling: false,
    reverseButtons: true,
    allowOutsideClick: false,
    allowEscapeKey: true,
    returnFocus: true,
    heightAuto: false,
    customClass: {
      container: 'tienda-alerta-container',
      popup: 'tienda-alerta',
      icon: 'tienda-alerta__icono',
      title: 'tienda-alerta__titulo',
      htmlContainer: 'tienda-alerta__descripcion',
      actions: 'tienda-alerta__acciones',
      confirmButton: 'tienda-alerta__confirmar',
      cancelButton: 'tienda-alerta__cancelar',
    },
  });

  exito(titulo: string, texto: string, nota?: string): void {
    const contenido = document.createElement('div');
    contenido.textContent = texto;
    if (nota) {
      const pie = document.createElement('small');
      pie.className = 'tienda-alerta__nota';
      pie.textContent = nota;
      contenido.append(pie);
    }
    void this.dialogo.fire({
      icon: 'success',
      iconHtml: '<i class="pi pi-check" aria-hidden="true"></i>',
      titleText: titulo,
      html: contenido,
      showCancelButton: false,
      confirmButtonText: 'Listo',
    });
  }

  success(titulo: string, descripcion?: string): void {
    toast.success(titulo, { description: descripcion });
  }

  error(titulo: string, descripcion?: string): void {
    toast.error(titulo, { description: descripcion, important: true });
  }

  info(titulo: string, descripcion?: string): void {
    toast.info(titulo, { description: descripcion });
  }

  warning(titulo: string, descripcion?: string): void {
    toast.warning(titulo, { description: descripcion });
  }

  /** Aviso con un botón de acción, por ejemplo «Deshacer» tras quitar algo. */
  conAccion(titulo: string, etiqueta: string, alHacer: () => void, descripcion?: string): void {
    toast(titulo, { description: descripcion, action: { label: etiqueta, onClick: () => alHacer() } });
  }

  async confirmDanger(options: DangerConfirmationOptions): Promise<boolean> {
    const neutro = options.tono === 'neutro';
    const result = await this.dialogo.fire({
      icon: neutro ? 'question' : 'warning',
      iconHtml: `<i class="pi ${neutro ? 'pi-arrow-right' : 'pi-exclamation-triangle'}" aria-hidden="true"></i>`,
      titleText: options.titulo,
      text: options.descripcion,
      showCancelButton: true,
      focusCancel: true,
      confirmButtonText: options.textoConfirmar,
      cancelButtonText: options.textoCancelar ?? 'Cancelar',
    });

    return result.isConfirmed;
  }
}
