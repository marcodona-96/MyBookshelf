import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCatalogSource, getDescription, searchBookPage, searchBooks } from './api'

beforeEach(() => vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', 'test-only-key'))
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const volume = (id = 'edition_1', isbn = '9788804376316') => ({
  id,
  volumeInfo: {
    title: 'Libro di prova', authors: ['Autrice di prova'], language: 'it',
    printType: 'BOOK', publisher: 'Editore di prova', publishedDate: '2021-02-01', pageCount: 312,
    industryIdentifiers: [{ type: 'ISBN_13', identifier: isbn }],
    imageLinks: { thumbnail: 'http://books.google.com/books/content?id=edition_1' },
    description: '<p>Una storia &amp; un viaggio.</p><p>Una seconda possibilità.</p>',
  },
  saleInfo: { isEbook: false },
})

describe('catalogo Google Books', () => {
  it('sfoglia le pagine usando i record grezzi, anche se molti sono esclusi dai filtri', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ totalItems: 100, items: [volume(), ...Array.from({ length: 19 }, () => ({}))] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [volume('second', '9781847941831')] })))
    vi.stubGlobal('fetch', fetchMock)
    const signal = new AbortController().signal
    const first = await searchBookPage('libri', signal, 'it-IT')
    expect(first.books).toHaveLength(1)
    expect(first.nextOffset).toBe(20)
    const second = await searchBookPage('libri', signal, 'it-IT', first.nextOffset)
    expect(second.books[0].id).toBe('google:second')
    expect(second.nextOffset).toBeUndefined()
    const params = fetchMock.mock.calls.map(call => new URL(call[0]).searchParams)
    expect(params.map(value => value.get('startIndex'))).toEqual(['0', '20'])
    expect(params[0].get('q')).toBe('libri')
    expect(params[0].get('langRestrict')).toBe('it')
    await expect(searchBookPage('libri', signal, 'it-IT', -1)).rejects.toThrow('Pagina')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('restituisce più edizioni distinte, con metadati e filtri coerenti, senza aggregarle per titolo', async () => {
    const isbns = ['9788804376316', '9788831003384', '9781520984438', '9781446108758', '9798841146032', '9781847941831']
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      totalItems: isbns.length, items: isbns.map((isbn, index) => volume(`edition_${index}`, isbn)),
    })))
    vi.stubGlobal('fetch', fetchMock)
    const result = await searchBooks('i fratelli karamazov', new AbortController().signal)
    expect(getCatalogSource()).toBe('Google Books')
    expect(result).toHaveLength(6)
    expect(result[0]).toMatchObject({
      id: 'google:edition_0', title: 'Libro di prova', author: 'Autrice di prova', publisher: 'Editore di prova',
      isbn: isbns[0], language: 'it', year: 2021, pages: 312,
      cover: 'https://books.google.com/books/content?id=edition_1',
      description: 'Una storia & un viaggio.\n\nUna seconda possibilità.',
    })
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.hostname).toBe('www.googleapis.com')
    expect(url.searchParams.get('q')).toBe('i fratelli karamazov')
    expect(url.searchParams.get('langRestrict')).toBe('it')
    expect(url.searchParams.get('printType')).toBe('books')
    expect(url.searchParams.get('maxResults')).toBe('40')
    expect(url.searchParams.get('key')).toBe('test-only-key')
  })

  it('esclude ISBN duplicati o errati, eBook, riviste e lingue diverse', async () => {
    const valid = volume()
    const foreign = { ...volume('foreign'), volumeInfo: { ...valid.volumeInfo, language: 'en' } }
    const magazine = { ...volume('magazine'), volumeInfo: { ...valid.volumeInfo, printType: 'MAGAZINE' } }
    const missing = { ...volume('missing'), volumeInfo: { ...valid.volumeInfo, industryIdentifiers: [] } }
    const ebook = { ...volume('ebook'), saleInfo: { isEbook: true } }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [foreign, magazine, missing, ebook, volume('invalid', '9788804376317'), valid, volume('duplicate')],
    }))))
    const result = await searchBooks('test', new AbortController().signal)
    expect(result.map(book => book.id)).toEqual(['google:edition_1'])
  })

  it.each([
    [429, 'Quota Google Books esaurita'],
    [403, 'non autorizza'],
    [503, 'non è disponibile'],
  ])('segnala errore HTTP %s senza mascherarlo con risultati Open Library', async (status, message) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(searchBooks('test', new AbortController().signal)).rejects.toThrow(message)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('distingue nessun risultato da una risposta malformata', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('{"totalItems":0}'))
      .mockResolvedValueOnce(new Response('{}')))
    expect(await searchBooks('test', new AbortController().signal)).toEqual([])
    await expect(searchBooks('test', new AbortController().signal)).rejects.toThrow('risposta non valida')
  })

  it('carica la trama Google senza HTML eseguibile e richiede la chiave per schede non memorizzate', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      volumeInfo: { description: '<script>bad()</script><p>Una trama &amp; niente altro.</p>' },
    })))
    vi.stubGlobal('fetch', fetchMock)
    expect(await getDescription('google:edition_1', new AbortController().signal)).toBe('Una trama & niente altro.')
    expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe('/books/v1/volumes/edition_1')
    vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', '')
    await expect(getDescription('google:edition_1', new AbortController().signal)).rejects.toThrow('Configura la chiave')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('usa isbn: e restituisce solo il codice equivalente, anche in una lingua diversa', async () => {
    const exact = volume('exact')
    exact.volumeInfo.language = 'en'
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [volume('wrong', '9781847941831'), exact],
    })))
    vi.stubGlobal('fetch', fetchMock)
    const result = await searchBooks('ISBN: 8804-37631-7', new AbortController().signal)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'google:exact', isbn: '9788804376316', language: 'en' })
    const params = new URL(fetchMock.mock.calls[0][0]).searchParams
    expect(params.get('q')).toBe('isbn:8804376317')
    expect(params.has('langRestrict')).toBe(false)
  })

  it('trova anche un record che riporta solo l’ISBN-10 equivalente all’ISBN-13 cercato', async () => {
    const exact = volume('exact')
    exact.volumeInfo.industryIdentifiers = [{ type: 'ISBN_10', identifier: '8804376317' }]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [exact] }))))
    const result = await searchBooks('9788804376316', new AbortController().signal)
    expect(result[0]).toMatchObject({ id: 'google:exact', isbn: '8804376317' })
  })

  it.each([
    ['978-8863113853', '9788863113853', '8863113858', []],
    ['8863113858', '8863113858', '9788863113853', []],
    ['978-8863113853', '9788863113853', '8863113858', [volume('wrong')]],
  ])('cerca anche il formato equivalente se %s non restituisce l’edizione', async (query, first, equivalent, items) => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ totalItems: items.length, items })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [volume('exact', '9788863113853'), volume('wrong')] })))
    vi.stubGlobal('fetch', fetchMock)
    const signal = new AbortController().signal
    const result = await searchBooks(query, signal)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'google:exact', isbn: '9788863113853' })
    expect(fetchMock.mock.calls.map(call => new URL(call[0]).searchParams.get('q')))
      .toEqual([`isbn:${first}`, `isbn:${equivalent}`])
    expect(fetchMock.mock.calls.every(call => call[1].signal === signal)).toBe(true)
  })

  it('non ripete la ricerca ISBN se trova l’edizione o se non esiste un ISBN-10 equivalente', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [volume('exact', '9788863113853')] })))
      .mockResolvedValueOnce(new Response('{"totalItems":0}'))
    vi.stubGlobal('fetch', fetchMock)
    const signal = new AbortController().signal
    expect(await searchBooks('9788863113853', signal)).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await searchBooks('9798841146032', signal)).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('non maschera errori o ricerche ISBN annullate con un secondo tentativo', async () => {
    const controller = new AbortController()
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 429 }))
      .mockImplementationOnce(() => {
        controller.abort()
        return Promise.resolve(new Response('{"totalItems":0}'))
      })
    vi.stubGlobal('fetch', fetchMock)
    await expect(searchBooks('9788863113853', new AbortController().signal)).rejects.toThrow('Quota')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await expect(searchBooks('9788863113853', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
