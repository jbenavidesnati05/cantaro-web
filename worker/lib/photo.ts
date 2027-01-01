import { ValidationError, type Coleccion } from './catalog.ts';

const MAX_BYTES = 2 * 1024 * 1024;
const MESSAGE = 'La foto debe ser JPEG de máximo 2 MB.';

/** Decodifica la foto (base64 sin prefijo) y exige JPEG de máximo 2 MB. */
export function validatePhoto(b64: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    throw new ValidationError(MESSAGE);
  }
  if (bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new ValidationError(MESSAGE);
  return bytes;
}

/** Ruta dentro de src/assets: `menu/<id>-<AAAAMMDDhhmmss>.jpg` (carta) o `crafts/…` (artesanías), en UTC. */
export function photoPath(coleccion: Coleccion, id: string, nowMs: number): string {
  const stamp = new Date(nowMs).toISOString().replace(/\D/g, '').slice(0, 14);
  return `${coleccion === 'carta' ? 'menu' : 'crafts'}/${id}-${stamp}.jpg`;
}
