/**
 * Datos del negocio.
 * - `null` → el bloque correspondiente se oculta en la interfaz.
 * - `// SUPUESTO` → dato de ejemplo verosímil; reemplazar antes de publicar (ver README).
 */

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
/** Horas en formato 24 h "HH:MM". `null` = cerrado ese día. */
export type DayHours = { open: string; close: string } | null;

export interface Business {
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  url: string;
  email: string;
  socialEmail: string;
  whatsapp: string | null;
  address: {
    street: string | null;
    locality: string;
    region: string;
    country: string;
  };
  mapsUrl: string | null;
  geo: { lat: number; lng: number } | null;
  hours: Record<DayKey, DayHours> | null;
  social: {
    facebook: string | null;
    instagram: string | null;
    tiktok: string | null;
  };
  timezone: string;
}

export const business: Business = {
  name: 'Cántaro arte & diseño',
  shortName: 'Cántaro',
  tagline: 'Un espacio de café y creación',
  description:
    'Café, artesanías y talleres creativos en Sibundoy, Putumayo. Un lugar cálido para tomar algo rico, descubrir objetos hechos a mano y aprender con las manos.',
  url: 'https://cantaroarte.com',
  email: 'hola@cantaroarte.com',
  socialEmail: 'redes@cantaroarte.com',
  whatsapp: '573103831420', // +57 310 3831420 (confirmado por el dueño)
  address: {
    street: 'Calle 17', // Confirmado por el dueño con el pin de Google Maps (28 dic 2026); sin número de casa
    locality: 'Sibundoy',
    region: 'Putumayo',
    country: 'CO',
  },
  mapsUrl: 'https://maps.app.goo.gl/Ue8XVo34QmbeKyzE8', // pin del local enviado por el dueño
  geo: { lat: 1.203758, lng: -76.916256 }, // del pin de Google Maps
  // Confirmado por el dueño (28 dic 2026): lunes a domingo, 9:00 a 19:00.
  hours: {
    mon: { open: '09:00', close: '19:00' },
    tue: { open: '09:00', close: '19:00' },
    wed: { open: '09:00', close: '19:00' },
    thu: { open: '09:00', close: '19:00' },
    fri: { open: '09:00', close: '19:00' },
    sat: { open: '09:00', close: '19:00' },
    sun: { open: '09:00', close: '19:00' },
  },
  social: {
    facebook: 'https://facebook.com/cantaroarte',
    instagram: 'https://instagram.com/cantaroarte',
    tiktok: null, // pendiente de crear
  },
  timezone: 'America/Bogota',
};
