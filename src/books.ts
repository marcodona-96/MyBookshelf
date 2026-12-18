import { normalizeIsbn, parseBookSearch, toIsbn13 } from './catalog'

export type Shelf = 'reading' | 'want' | 'read'
export type Book = {
  id: string
  title: string
  author: string
  cover?: string
  genre: string
  year?: number
  pages?: number
  description?: string
  color: string
  workId?: string
  isbn?: string
  publisher?: string
  language?: string
}
export type SavedBook = { book: Book; shelf: Shelf; progress: number; rating: number; startedOn?: string; finishedOn?: string }
export type Library = Record<string, SavedBook>

export const MAX_MANUAL_COVER_BYTES = 1024 * 1024
export const manualCoverTypes = ['image/jpeg', 'image/png', 'image/webp'] as const

export function isManualBook(id: Book['id']): boolean {
  return id.startsWith('manual:')
}

export function isManualCover(cover: unknown): cover is string {
  if (typeof cover !== 'string') return false
  const comma = cover.indexOf(',')
  if (!manualCoverTypes.some(type => cover.slice(0, comma) === `data:${type};base64`)) return false
  if (cover.length - comma - 1 > Math.ceil(MAX_MANUAL_COVER_BYTES / 3) * 4) return false
  const encoded = cover.slice(comma + 1)
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
  return encoded.length > 0 && encoded.length % 4 === 0
    && encoded.length * 3 / 4 - padding <= MAX_MANUAL_COVER_BYTES
    && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
}

export function hasBookGenre(genre: Book['genre']): boolean {
  return Boolean(genre.trim()) && genre !== 'Dal catalogo'
}

export function mergeCatalogBooks(previous: Book[], incoming: Book[]): Book[] {
  const combined = [...previous]
  const ids = new Set(previous.map(book => book.id))
  const isbns = new Set(previous.map(book => toIsbn13(book.isbn)).filter(Boolean))
  for (const book of incoming) {
    const isbn = toIsbn13(book.isbn)
    if (ids.has(book.id) || (isbn && isbns.has(isbn))) continue
    combined.push(book)
    ids.add(book.id)
    if (isbn) isbns.add(isbn)
  }
  return combined
}

const cover = (isbn: string) => `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`

export const books: Book[] = [
  {
    id: 'seed-midnight', title: 'La biblioteca di mezzanotte', author: 'Matt Haig',
    cover: cover('9780525559474'), genre: 'Narrativa', year: 2020, pages: 336, color: '#aeb8c9',
    description: 'Nora si trova in una biblioteca fuori dal tempo: ogni volume custodisce una vita che avrebbe potuto vivere. Tra scelte diverse, rimpianti e possibilità inattese, inizia a interrogarsi su ciò che rende una vita davvero sua. Un romanzo sulle seconde occasioni e sul valore delle piccole cose.',
  },
  {
    id: 'seed-atomic', title: 'Atomic Habits', author: 'James Clear',
    cover: cover('9781847941831'), genre: 'Crescita personale', year: 2018, pages: 320, color: '#e8e1cf',
    description: 'Come possono cambiamenti minuscoli produrre risultati duraturi? James Clear esplora il rapporto tra abitudini, ambiente e identità, proponendo strumenti pratici per costruire routine sostenibili e abbandonare quelle che ci ostacolano.',
  },
  {
    id: 'seed-circe', title: 'Circe', author: 'Madeline Miller',
    cover: cover('9780316556347'), genre: 'Fantasy', year: 2018, pages: 416, color: '#bb7745',
    description: 'Figlia del dio del sole, Circe non sembra possedere la potenza della sua famiglia. Scoprirà invece un talento diverso, capace di cambiarne il destino. Nell’esilio sull’isola di Eea, incontri con dèi e mortali diventano il percorso di una donna verso la propria indipendenza. Una rilettura del mito dalla prospettiva di chi ne è rimasta ai margini.',
  },
  {
    id: 'seed-alchemist', title: 'L’alchimista', author: 'Paulo Coelho',
    cover: cover('9780061122415'), genre: 'Narrativa', year: 1988, pages: 208, color: '#c19b4b',
    description: 'Un giovane pastore andaluso parte alla ricerca di un tesoro sognato vicino alle piramidi d’Egitto. Il viaggio lo conduce attraverso il deserto, tra incontri e prove che trasformano il significato stesso della sua ricerca. Una favola sul coraggio di ascoltare le proprie aspirazioni.',
  },
  {
    id: 'seed-hugos', title: 'I sette mariti di Evelyn Hugo', author: 'Taylor Jenkins Reid',
    cover: cover('9781501161933'), genre: 'Romance', year: 2017, pages: 400, color: '#2d725c',
    description: 'Una leggendaria attrice di Hollywood decide di raccontare la propria vita a una giornalista ancora sconosciuta. Dietro la carriera e i matrimoni della diva emergono ambizioni, compromessi e un amore tenuto nascosto. Ma perché ha scelto proprio lei per confidarsi?',
  },
  {
    id: 'seed-silent', title: 'La paziente silenziosa', author: 'Alex Michaelides',
    cover: cover('9781250301697'), genre: 'Thriller', year: 2019, pages: 352, color: '#d3c5a8',
    description: 'Dopo un evento violento che sconvolge la sua vita, una pittrice smette di parlare. Uno psicoterapeuta è determinato a comprenderne il silenzio. La sua indagine si inoltra tra ricordi, ossessioni e verità inaffidabili, fino a mettere in discussione ciò che credeva di sapere.',
  },
  {
    id: 'seed-days', title: 'Finché il caffè è caldo', author: 'Toshikazu Kawaguchi',
    cover: cover('9781529029581'), genre: 'Narrativa', year: 2015, pages: 192, color: '#abc0bf',
    description: 'In un piccolo caffè di Tokyo, una sedia particolare offre la possibilità di tornare nel passato. Ci sono però regole precise e il presente non può essere cambiato. Le persone che scelgono di sedervisi scoprono che ritrovare qualcuno può comunque trasformare il loro sguardo sul futuro.',
  },
  {
    id: 'seed-little', title: 'Il piccolo principe', author: 'Antoine de Saint-Exupéry',
    cover: cover('9780156012195'), genre: 'Classici', year: 1943, pages: 96, color: '#a9bfd4',
    description: 'Un aviatore rimasto solo nel deserto incontra un piccolo viaggiatore arrivato da un altro pianeta. Il racconto dei suoi incontri rivela contraddizioni del mondo adulto e domande semplici quanto profonde sull’amicizia, sulla cura e sulla responsabilità verso chi amiamo.',
  },
  {
    id: 'seed-pride', title: 'Orgoglio e pregiudizio', author: 'Jane Austen',
    cover: cover('9780141439518'), genre: 'Classici', year: 1813, pages: 432, color: '#65765c',
    description: 'Nella campagna inglese, Elizabeth Bennet affronta aspettative familiari e convenzioni sociali con intelligenza e ironia. L’incontro con il riservato signor Darcy mette alla prova le prime impressioni di entrambi. Un romanzo di sentimenti, differenze di classe e giudizi da riconsiderare.',
  },
  {
    id: 'seed-sapiens', title: 'Sapiens. Da animali a dèi', author: 'Yuval Noah Harari',
    cover: cover('9780062316097'), genre: 'Saggistica', year: 2011, pages: 464, color: '#e8e1cd',
    description: 'Un percorso attraverso la storia della nostra specie, dalle prime comunità umane alle società contemporanee. Harari collega trasformazioni cognitive, agricoltura, istituzioni e scienza per interrogarsi su come l’umanità abbia costruito il mondo in cui vive.',
  },
]

export const shelfLabels: Record<Shelf, string> = {
  reading: 'In lettura', want: 'Da leggere', read: 'Letti',
}
export const STORAGE_KEY = 'tra-le-righe.library.v1'

const dayMs = 86_400_000

export function isReadingDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function parseLibrary(raw: string | null): Library {
  if (raw === null) return {}
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Libreria non valida')
  const library: Library = {}
  for (const [id, entry] of Object.entries(parsed)) {
    if (!entry || typeof entry !== 'object') throw new Error('Libro salvato non valido')
    const item = entry as Record<string, unknown>
    const book = item.book
    if (!book || typeof book !== 'object') throw new Error('Dati del libro non validi')
    const value = book as Record<string, unknown>
    if (value.id !== id || typeof value.title !== 'string' || typeof value.author !== 'string'
      || typeof value.genre !== 'string' || typeof value.color !== 'string'
      || (value.cover !== undefined && (typeof value.cover !== 'string'
        || (!value.cover.startsWith('https://') && !(isManualBook(id) && isManualCover(value.cover)))))
      || (value.description !== undefined && typeof value.description !== 'string')
      || (value.year !== undefined && (typeof value.year !== 'number' || !Number.isFinite(value.year)))
      || (value.pages !== undefined && (typeof value.pages !== 'number' || !Number.isFinite(value.pages) || value.pages <= 0))
      || (value.workId !== undefined && (typeof value.workId !== 'string' || !/^\/works\/OL\d+W$/.test(value.workId)))
      || (value.isbn !== undefined && normalizeIsbn(value.isbn) !== value.isbn)
      || (value.publisher !== undefined && typeof value.publisher !== 'string')
      || (value.language !== undefined && typeof value.language !== 'string')
      || !['reading', 'want', 'read'].includes(String(item.shelf))
      || typeof item.progress !== 'number' || !Number.isFinite(item.progress) || item.progress < 0 || item.progress > 100
      || typeof item.rating !== 'number' || !Number.isInteger(item.rating) || item.rating < 0 || item.rating > 5) {
      throw new Error('Il formato della libreria salvata non è valido')
    }
    const { startedOn, finishedOn } = item
    if ((startedOn !== undefined && !isReadingDate(startedOn))
      || (finishedOn !== undefined && !isReadingDate(finishedOn))
      || (startedOn && finishedOn && finishedOn < startedOn)) {
      throw new Error('Le date di lettura salvate non sono valide')
    }
    library[id] = {
      book: value as Book, shelf: item.shelf as Shelf, progress: item.progress, rating: item.rating,
      ...(startedOn !== undefined && { startedOn }),
      ...(finishedOn !== undefined && { finishedOn }),
    }
  }
  return library
}

export function setBookShelf(library: Library, book: Book, shelf: Shelf): Library {
  const previous = library[book.id]
  return {
    ...library,
    [book.id]: {
      ...previous, book, shelf,
      progress: shelf === 'read' ? 100 : previous?.shelf === 'read' ? 0 : previous?.progress ?? 0,
      rating: previous?.rating ?? 0,
    },
  }
}

export function getReadingStatistics(library: Library) {
  const monthlyCompletions = Array.from({ length: 12 }, () => 0)
  const genres = new Map<string, number>()
  const intervals: { start: number; end: number }[] = []
  let completed = 0
  let pages = 0

  for (const { book, shelf, startedOn, finishedOn } of Object.values(library)) {
    if (shelf !== 'read') continue
    completed++
    if (hasBookGenre(book.genre)) genres.set(book.genre, (genres.get(book.genre) ?? 0) + 1)
    if (!finishedOn) continue
    monthlyCompletions[Number(finishedOn.slice(5, 7)) - 1]++
    if (!startedOn || !book.pages) continue
    pages += book.pages
    intervals.push({ start: Date.parse(startedOn) / dayMs, end: Date.parse(finishedOn) / dayMs })
  }

  let days = 0
  let lastEnd = -Infinity
  // Count each calendar day once, even when reading several books in parallel.
  for (const { start, end } of intervals.sort((a, b) => a.start - b.start)) {
    days += Math.max(0, end - Math.max(start, lastEnd + 1) + 1)
    lastEnd = Math.max(lastEnd, end)
  }

  return {
    completed, monthlyCompletions,
    pagesPerDay: days ? pages / days : null,
    genres: [...genres].sort(([nameA, countA], [nameB, countB]) => countB - countA || nameA.localeCompare(nameB, 'it')),
  }
}

export function filterBooks(items: Book[], query: string, genre: string): Book[] {
  const search = parseBookSearch(query)
  if (search.kind === 'invalid-isbn') return []
  const normalized = query.trim().toLocaleLowerCase('it')
  return items.filter(book =>
    (genre === 'Tutti' || book.genre === genre)
    && (search.kind === 'isbn'
      ? toIsbn13(book.isbn) === toIsbn13(search.isbn)
      : `${book.title} ${book.author} ${book.isbn ?? ''}`.toLocaleLowerCase('it').includes(normalized)),
  )
}
