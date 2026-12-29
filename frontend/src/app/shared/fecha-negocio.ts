import { ZONA_HORARIA_MEXICO } from './fecha-mexico.pipe';

/**
 * El día de hoy (AAAA-MM-DD) en el calendario del negocio. `toISOString` da el día en UTC, que desde
 * las 18:00 de México ya es mañana. Sin zona, o con una que el navegador no conoce, usa la de México.
 */
export function hoyEnNegocio(zona: string | null | undefined, ahora = new Date()): string {
  let formato: Intl.DateTimeFormat;
  try {
    formato = formatoDia(zona || ZONA_HORARIA_MEXICO);
  } catch {
    formato = formatoDia(ZONA_HORARIA_MEXICO);
  }
  const partes = new Map(formato.formatToParts(ahora).map(({ type, value }) => [type, value]));
  return `${partes.get('year')}-${partes.get('month')}-${partes.get('day')}`;
}

/** «29 dic 2026» o «29 dic 2026, 14:05» en el calendario del negocio; vacío sin fecha. */
export function fechaEnNegocio(valor: string | null | undefined, zona: string | null | undefined, conHora = false): string {
  if (!valor) return '';
  const opciones: Intl.DateTimeFormatOptions = {
    day: 'numeric', month: 'short', year: 'numeric',
    ...(conHora && { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  };
  try {
    return new Intl.DateTimeFormat('es-MX', { ...opciones, timeZone: zona || ZONA_HORARIA_MEXICO }).format(new Date(valor));
  } catch {
    return new Intl.DateTimeFormat('es-MX', { ...opciones, timeZone: ZONA_HORARIA_MEXICO }).format(new Date(valor));
  }
}

function formatoDia(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
}
