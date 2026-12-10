// Países de Latinoamérica y España con sus zonas horarias IANA (un país puede tener varias, como México).
export interface Country { code: string; name: string; zones: string[] }

export const COUNTRIES: Country[] = [
  { code: 'AR', name: 'Argentina', zones: ['America/Argentina/Buenos_Aires'] },
  { code: 'BO', name: 'Bolivia', zones: ['America/La_Paz'] },
  { code: 'BR', name: 'Brasil', zones: ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha'] },
  { code: 'CL', name: 'Chile', zones: ['America/Santiago', 'America/Punta_Arenas', 'Pacific/Easter'] },
  { code: 'CO', name: 'Colombia', zones: ['America/Bogota'] },
  { code: 'CR', name: 'Costa Rica', zones: ['America/Costa_Rica'] },
  { code: 'CU', name: 'Cuba', zones: ['America/Havana'] },
  { code: 'DO', name: 'República Dominicana', zones: ['America/Santo_Domingo'] },
  { code: 'EC', name: 'Ecuador', zones: ['America/Guayaquil', 'Pacific/Galapagos'] },
  { code: 'ES', name: 'España', zones: ['Europe/Madrid', 'Atlantic/Canary'] },
  { code: 'GT', name: 'Guatemala', zones: ['America/Guatemala'] },
  { code: 'HN', name: 'Honduras', zones: ['America/Tegucigalpa'] },
  { code: 'MX', name: 'México', zones: ['America/Mexico_City', 'America/Cancun', 'America/Monterrey', 'America/Chihuahua', 'America/Hermosillo', 'America/Mazatlan', 'America/Tijuana'] },
  { code: 'NI', name: 'Nicaragua', zones: ['America/Managua'] },
  { code: 'PA', name: 'Panamá', zones: ['America/Panama'] },
  { code: 'PE', name: 'Perú', zones: ['America/Lima'] },
  { code: 'PR', name: 'Puerto Rico', zones: ['America/Puerto_Rico'] },
  { code: 'PY', name: 'Paraguay', zones: ['America/Asuncion'] },
  { code: 'SV', name: 'El Salvador', zones: ['America/El_Salvador'] },
  { code: 'UY', name: 'Uruguay', zones: ['America/Montevideo'] },
  { code: 'VE', name: 'Venezuela', zones: ['America/Caracas'] },
];

export const flagOf = (code: string): string =>
  code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : '';

export const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** Fecha y hora en la zona elegida por el usuario. Los horarios se guardan en UTC; solo se convierten al mostrarlos. */
export function fmtDate(iso: string | null | undefined, tz: string, long = false): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('es', { timeZone: tz, dateStyle: long ? 'full' : 'short', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return new Date(iso).toISOString();
  }
}

/** Imagen de la bandera (los emojis de bandera no se ven en Windows). */
export const flagUrl = (code: string, w: 20 | 40 | 80 | 160 = 40): string => `https://flagcdn.com/w${w}/${code.toLowerCase()}.png`;

/** País que corresponde a una zona horaria (para sugerirlo al armar el perfil). */
export function countryFromZone(zone: string): string | null {
  if (zone.startsWith('America/Argentina/') || zone === 'America/Buenos_Aires') return 'AR';
  return COUNTRIES.find((c) => c.zones.includes(zone))?.code ?? null;
}
