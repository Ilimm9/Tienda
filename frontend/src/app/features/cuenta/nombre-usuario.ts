import { AuthenticatedUser } from '../auth/auth.models';

/** "Nombres PrimerApellido"; vacío si la sesión no trae perfil. */
export function nombreCorto(usuario: AuthenticatedUser | null | undefined): string {
  return [usuario?.nombres, usuario?.primer_apellido].map((parte) => parte?.trim()).filter(Boolean).join(' ');
}

export function nombreCompleto(usuario: AuthenticatedUser | null | undefined): string {
  return [usuario?.nombres, usuario?.primer_apellido, usuario?.segundo_apellido]
    .map((parte) => parte?.trim())
    .filter(Boolean)
    .join(' ');
}

/** Iniciales de nombre y apellido; sin perfil, la inicial del correo. */
export function inicialesUsuario(usuario: AuthenticatedUser | null | undefined): string {
  const nombre = usuario?.nombres?.trim().charAt(0) ?? '';
  const apellido = usuario?.primer_apellido?.trim().charAt(0) ?? '';
  const iniciales = `${nombre}${apellido}` || usuario?.correo?.trim().charAt(0) || '';
  return iniciales.toUpperCase();
}
