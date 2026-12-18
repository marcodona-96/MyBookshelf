export const catalogLocales = {
  'it-IT': { label: 'Italiano / Italia', language: 'it', openLibraryLanguage: 'ita', country: 'IT', countryName: 'Italia' },
  'en-GB': { label: 'English / Regno Unito', language: 'en', openLibraryLanguage: 'eng', country: 'GB', countryName: 'Regno Unito' },
  'en-US': { label: 'English / Stati Uniti', language: 'en', openLibraryLanguage: 'eng', country: 'US', countryName: 'Stati Uniti' },
  'fr-FR': { label: 'Français / Francia', language: 'fr', openLibraryLanguage: 'fre', country: 'FR', countryName: 'Francia' },
  'de-DE': { label: 'Deutsch / Germania', language: 'de', openLibraryLanguage: 'ger', country: 'DE', countryName: 'Germania' },
  'es-ES': { label: 'Español / Spagna', language: 'es', openLibraryLanguage: 'spa', country: 'ES', countryName: 'Spagna' },
  'pt-PT': { label: 'Português / Portogallo', language: 'pt', openLibraryLanguage: 'por', country: 'PT', countryName: 'Portogallo' },
} as const

export type CatalogLocale = keyof typeof catalogLocales
export const CATALOG_LOCALE_KEY = 'tra-le-righe.catalog-locale.v1'
export const catalogGenres = ['Tutti', 'Narrativa', 'Fantasy', 'Romance', 'Thriller', 'Classici', 'Crescita personale', 'Saggistica'] as const
export type CatalogGenre = typeof catalogGenres[number]

export function isCatalogLocale(value: unknown): value is CatalogLocale {
  return typeof value === 'string' && Object.hasOwn(catalogLocales, value)
}

export function normalizeIsbn(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const isbn = value.replace(/[-\s]/g, '').toUpperCase()
  if (/^\d{13}$/.test(isbn) && /^(978|979)/.test(isbn)) {
    const sum = [...isbn].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0)
    if (sum % 10 === 0) return isbn
  }
  if (/^\d{9}[\dX]$/.test(isbn)) {
    const sum = [...isbn].reduce((total, digit, index) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - index), 0)
    if (sum % 11 === 0) return isbn
  }
  return undefined
}

export function toIsbn13(value: unknown): string | undefined {
  const isbn = normalizeIsbn(value)
  if (!isbn || isbn.length === 13) return isbn
  const body = `978${isbn.slice(0, 9)}`
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0)
  return `${body}${(10 - sum % 10) % 10}`
}

export function toIsbn10(value: unknown): string | undefined {
  const isbn = normalizeIsbn(value)
  if (!isbn || isbn.length === 10) return isbn
  if (!isbn.startsWith('978')) return undefined
  const body = isbn.slice(3, 12)
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (10 - index), 0)
  const check = (11 - sum % 11) % 11
  return `${body}${check === 10 ? 'X' : check}`
}

export type BookSearch =
  | { kind: 'text'; text: string }
  | { kind: 'isbn'; isbn: string }
  | { kind: 'invalid-isbn' }

export function parseBookSearch(query: string): BookSearch {
  const text = query.trim()
  const prefix = text.match(/^ISBN(?:[-\s]?(10|13))?\b\s*:?\s*/i)
  const candidate = prefix ? text.slice(prefix[0].length) : text
  const isbn = normalizeIsbn(candidate)
  if (isbn && (!prefix?.[1] || isbn.length === Number(prefix[1]))) return { kind: 'isbn', isbn }
  if (prefix || (/^[\dXx\s-]+$/.test(candidate) && candidate.replace(/[-\s]/g, '').length >= 10)) {
    return { kind: 'invalid-isbn' }
  }
  return { kind: 'text', text }
}

