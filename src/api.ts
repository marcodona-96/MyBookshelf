import type { Book } from './books'
import { mergeCatalogBooks } from './books'
import { catalogLocales, normalizeIsbn, parseBookSearch, toIsbn10, toIsbn13 } from './catalog'
import type { CatalogGenre, CatalogLocale } from './catalog'

export type CatalogPage = { books: Book[]; nextOffset?: number }

const subjects: Record<Exclude<CatalogGenre, 'Tutti'>, string> = {
  Narrativa: 'fiction', Fantasy: 'fantasy', Romance: 'romance', Thriller: 'thriller',
  Classici: 'classics', 'Crescita personale': 'self-help', Saggistica: 'nonfiction',
}

export function getCatalogSource(): 'Google Books' | 'Open Library' {
  return import.meta.env.VITE_GOOGLE_BOOKS_API_KEY?.trim() ? 'Google Books' : 'Open Library'
}

export async function searchBooks(query: string, signal: AbortSignal, locale: CatalogLocale = 'it-IT'): Promise<Book[]> {
  return (await searchBookPage(query, signal, locale)).books
}

export async function discoverBooks(signal: AbortSignal, locale: CatalogLocale, genre: CatalogGenre = 'Tutti', offset = 0): Promise<CatalogPage> {
  validateOffset(offset)
  const query = genre === 'Tutti' ? '' : `subject:${subjects[genre]}`
  let result = await searchOpenLibrary(query, signal, locale, undefined, offset)
  let books = mergeCatalogBooks([], result.books)
  for (let attempt = 1; books.length < 20 && result.nextOffset !== undefined && attempt < 5; attempt++) {
    signal.throwIfAborted()
    result = await searchOpenLibrary(query, signal, locale, undefined, result.nextOffset)
    books = mergeCatalogBooks(books, result.books)
  }
  return { ...result, books: books.map(book => ({ ...book, genre: genre === 'Tutti' ? book.genre : genre })) }
}

function validateOffset(offset: number) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Pagina del catalogo non valida.')
}

export async function searchBookPage(query: string, signal: AbortSignal, locale: CatalogLocale = 'it-IT', offset = 0): Promise<CatalogPage> {
  validateOffset(offset)
  const search = parseBookSearch(query)
  if (search.kind === 'invalid-isbn') throw new Error('ISBN non valido. Usa un ISBN-10 o ISBN-13 completo e controlla la cifra finale; spazi e trattini sono ammessi.')
  const isbn = search.kind === 'isbn' ? search.isbn : undefined
  const text = search.kind === 'text' ? search.text : search.isbn
  if (!text) throw new Error('Inserisci un titolo, un autore o un ISBN.')
  const searchCatalog = getCatalogSource() === 'Google Books' ? searchGoogleBooks : searchOpenLibrary
  const result = await searchCatalog(text, signal, locale, isbn, offset)
  if (result.books.length || !isbn) return result
  const equivalent = isbn.length === 13 ? toIsbn10(isbn) : toIsbn13(isbn)
  if (!equivalent) return result
  signal.throwIfAborted()
  return searchCatalog(equivalent, signal, locale, equivalent)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function plainDescription(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const document = new DOMParser().parseFromString(value.replace(/<\/(?:p|div|li)>|<br\s*\/?>/gi, '\n\n'), 'text/html')
  document.querySelectorAll('script, style').forEach(element => element.remove())
  return document.body.textContent?.trim() || undefined
}

async function requestGoogleBooks(path: string, params: URLSearchParams, signal: AbortSignal): Promise<Record<string, unknown>> {
  const key = import.meta.env.VITE_GOOGLE_BOOKS_API_KEY?.trim()
  if (!key) throw new Error('Configura la chiave API Google Books per aprire questa scheda.')
  params.set('key', key)
  const response = await fetch(`https://www.googleapis.com/books/v1/volumes${path}?${params}`, { signal })
  if (response.status === 429) throw new Error('Quota Google Books esaurita. Controlla la quota della chiave nella console Google Cloud e riprova più tardi.')
  if (response.status === 400 || response.status === 401 || response.status === 403) {
    throw new Error('Google Books non autorizza la richiesta. Verifica la chiave, l’attivazione della Books API, le restrizioni del sito e la quota nella console Google Cloud.')
  }
  if (!response.ok) throw new Error('Google Books non è disponibile. Riprova tra poco.')
  const data: unknown = await response.json()
  if (!isRecord(data) || 'error' in data) throw new Error('Google Books ha restituito una risposta non valida.')
  return data
}

async function searchGoogleBooks(query: string, signal: AbortSignal, locale: CatalogLocale, requestedIsbn?: string, offset = 0): Promise<CatalogPage> {
  const market = catalogLocales[locale]
  const params = new URLSearchParams({
    q: requestedIsbn ? `isbn:${requestedIsbn}` : query, printType: 'books',
    maxResults: '40', startIndex: String(offset), orderBy: 'relevance',
  })
  if (!requestedIsbn) params.set('langRestrict', market.language)
  const data = await requestGoogleBooks('', params, signal)
  if (data.totalItems === 0 && data.items === undefined) return { books: [] }
  if (!Array.isArray(data.items)) throw new Error('Google Books ha restituito una risposta non valida.')
  const seen = new Set<string>()
  const books = data.items.flatMap((item: unknown): Book[] => {
    if (!isRecord(item) || typeof item.id !== 'string' || !/^[\w-]+$/.test(item.id) || !isRecord(item.volumeInfo)) return []
    const info = item.volumeInfo
    if (typeof info.title !== 'string' || !info.title.trim() || (!requestedIsbn && info.language !== market.language)
      || (info.printType !== undefined && info.printType !== 'BOOK')
      || (isRecord(item.saleInfo) && item.saleInfo.isEbook === true)
      || !Array.isArray(info.industryIdentifiers)) return []
    const isbns = info.industryIdentifiers.flatMap((identifier: unknown): string[] => {
      if (!isRecord(identifier) || !['ISBN_10', 'ISBN_13'].includes(String(identifier.type))) return []
      const isbn = normalizeIsbn(identifier.identifier)
      return isbn ? [isbn] : []
    })
    const matches = requestedIsbn ? isbns.filter(value => toIsbn13(value) === toIsbn13(requestedIsbn)) : isbns
    const isbn = matches.find(value => value.length === 13) ?? matches[0]
    const identity = toIsbn13(isbn)
    if (!isbn || !identity || seen.has(identity)) return []
    seen.add(identity)
    const image = isRecord(info.imageLinks) ? info.imageLinks.thumbnail ?? info.imageLinks.smallThumbnail : undefined
    const year = typeof info.publishedDate === 'string' ? info.publishedDate.match(/^\d{4}\b/)?.[0] : undefined
    return [{
      id: `google:${item.id}`, title: info.title, isbn, language: typeof info.language === 'string' ? info.language : undefined,
      author: Array.isArray(info.authors) ? info.authors.filter(author => typeof author === 'string').join(', ') || 'Autore non disponibile' : 'Autore non disponibile',
      genre: 'Dal catalogo', color: '#b7bda9',
      cover: typeof image === 'string' && /^https?:\/\//.test(image) ? image.replace(/^http:/, 'https:') : undefined,
      publisher: typeof info.publisher === 'string' ? info.publisher : undefined,
      year: year ? Number(year) : undefined,
      pages: typeof info.pageCount === 'number' && Number.isFinite(info.pageCount) && info.pageCount > 0 ? info.pageCount : undefined,
      description: plainDescription(info.description),
    }]
  })
  const nextOffset = offset + data.items.length
  const more = data.items.length > 0 && (data.items.length === 40
    || (typeof data.totalItems === 'number' && nextOffset < data.totalItems))
  return { books, nextOffset: !requestedIsbn && more ? nextOffset : undefined }
}

async function searchOpenLibrary(query: string, signal: AbortSignal, locale: CatalogLocale, requestedIsbn?: string, offset = 0): Promise<CatalogPage> {
  const market = catalogLocales[locale]
  const params = new URLSearchParams({
    q: requestedIsbn ? `isbn:${requestedIsbn}` : `${query ? `(${query}) AND ` : ''}language:${market.openLibraryLanguage} AND isbn:*`,
    limit: '24', offset: String(offset), lang: market.language, 'editions.sort': 'new',
    fields: 'key,author_name,editions,editions.key,editions.title,editions.language,editions.isbn,editions.publisher,editions.publish_date,editions.cover_i',
  })
  const response = await fetch(`https://openlibrary.org/search.json?${params}`, { signal })
  if (!response.ok) throw new Error('La ricerca non è disponibile. Riprova tra poco.')
  const data: unknown = await response.json()
  if (!data || typeof data !== 'object' || !('docs' in data) || !Array.isArray(data.docs)) {
    throw new Error('Il catalogo ha restituito una risposta non valida.')
  }
  const books = data.docs.flatMap((doc: unknown): Book[] => {
    if (!doc || typeof doc !== 'object') return []
    const d = doc as Record<string, unknown>
    if (typeof d.key !== 'string' || !/^\/works\/OL\d+W$/.test(d.key)) return []
    if (!d.editions || typeof d.editions !== 'object' || !('docs' in d.editions) || !Array.isArray(d.editions.docs)) return []
    const editions = d.editions.docs.filter((edition: unknown): edition is Record<string, unknown> =>
      !!edition && typeof edition === 'object')
    const edition = editions.find(e =>
      typeof e.key === 'string' && /^\/books\/OL\d+M$/.test(e.key)
      && typeof e.title === 'string' && e.title.trim().length > 0
      && (requestedIsbn || (Array.isArray(e.language) && e.language.includes(market.openLibraryLanguage)))
      && Array.isArray(e.isbn) && e.isbn.some(value => normalizeIsbn(value)
        && (!requestedIsbn || toIsbn13(value) === toIsbn13(requestedIsbn))),
    )
    if (!edition || typeof edition.key !== 'string' || typeof edition.title !== 'string' || !Array.isArray(edition.isbn)) return []
    const isbns = edition.isbn.map(normalizeIsbn).filter((isbn): isbn is string => !!isbn)
    const matches = requestedIsbn ? isbns.filter(value => toIsbn13(value) === toIsbn13(requestedIsbn)) : isbns
    const isbn = matches.find(value => value.length === 13) ?? matches[0]
    const languages = Array.isArray(edition.language) ? edition.language.filter((value): value is string => typeof value === 'string') : []
    const language = requestedIsbn
      ? languages.map(code => Object.values(catalogLocales).find(value => value.openLibraryLanguage === code)?.language ?? code).join(', ') || undefined
      : market.language
    const dates = Array.isArray(edition.publish_date) ? edition.publish_date : []
    const date = dates.find((value): value is string => typeof value === 'string' && /\b\d{4}\b/.test(value))
    const year = date?.match(/\b\d{4}\b/)?.[0]
    return [{
      id: edition.key, workId: d.key, title: edition.title,
      author: Array.isArray(d.author_name) ? d.author_name.filter(a => typeof a === 'string').join(', ') || 'Autore non disponibile' : 'Autore non disponibile',
      cover: typeof edition.cover_i === 'number' && edition.cover_i > 0 ? `https://covers.openlibrary.org/b/id/${edition.cover_i}-L.jpg` : undefined,
      genre: 'Dal catalogo',
      year: year ? Number(year) : undefined,
      color: '#b7bda9', isbn, language,
      publisher: Array.isArray(edition.publisher) ? edition.publisher.filter(p => typeof p === 'string').join(', ') || undefined : undefined,
    }]
  })
  const nextOffset = offset + data.docs.length
  const more = data.docs.length > 0 && (data.docs.length === 24
    || ('numFound' in data && typeof data.numFound === 'number' && nextOffset < data.numFound))
  return { books, nextOffset: !requestedIsbn && more ? nextOffset : undefined }
}

export async function getDescription(id: string, signal: AbortSignal, workId?: string): Promise<string | undefined> {
  const googleId = id.match(/^google:([\w-]+)$/)?.[1]
  if (googleId) {
    const data = await requestGoogleBooks(`/${encodeURIComponent(googleId)}`, new URLSearchParams(), signal)
    if (!isRecord(data.volumeInfo)) throw new Error('La scheda Google Books non è valida.')
    return plainDescription(data.volumeInfo.description)
  }
  if (!/^\/(?:works\/OL\d+W|books\/OL\d+M)$/.test(id)
    || (workId !== undefined && !/^\/works\/OL\d+W$/.test(workId))) throw new Error('Identificativo del libro non valido.')
  const response = await fetch(`https://openlibrary.org${id}.json`, { signal })
  if (!response.ok) throw new Error('Non è stato possibile caricare la trama. Riprova.')
  const data: unknown = await response.json()
  if (!data || typeof data !== 'object') throw new Error('La scheda del libro non è valida.')
  if (!('description' in data) || data.description == null) {
    return workId && id.startsWith('/books/') ? getDescription(workId, signal) : undefined
  }
  const desc: unknown = data.description
  if (typeof desc === 'string') return desc
  if (desc && typeof desc === 'object' && 'value' in desc && typeof desc.value === 'string') return desc.value
  throw new Error('Il formato della trama non è supportato.')
}
