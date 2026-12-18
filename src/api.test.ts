import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { discoverBooks, getDescription, searchBooks } from './api'

beforeEach(() => vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', ''))
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('catalogo Open Library', () => {
  it('esplora tutte le opere nella lingua scelta e pagina anche attraverso record esclusi', async () => {
    vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', 'test-only-key')
    const doc = { key: '/works/OL123W', editions: { docs: [
      { key: '/books/OL456M', title: 'Un livre', language: ['fre'], isbn: ['9788831003384'] },
    ] } }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ docs: [doc, ...Array.from({ length: 23 }, () => ({}))] })))
      .mockResolvedValueOnce(new Response('{"docs":[]}'))
      .mockResolvedValueOnce(new Response('{"docs":[]}'))
    vi.stubGlobal('fetch', fetchMock)
    const signal = new AbortController().signal
    const first = await discoverBooks(signal, 'fr-FR')
    expect(first.books[0]).toMatchObject({ title: 'Un livre', language: 'fr' })
    expect(first.nextOffset).toBeUndefined()
    expect(await discoverBooks(signal, 'fr-FR', 'Fantasy', 24)).toEqual({ books: [], nextOffset: undefined })
    const params = fetchMock.mock.calls.map(call => new URL(call[0]).searchParams)
    expect(new URL(fetchMock.mock.calls[0][0]).hostname).toBe('openlibrary.org')
    expect(params[0].get('q')).toBe('language:fre AND isbn:*')
    expect(params[2].get('q')).toBe('(subject:fantasy) AND language:fre AND isbn:*')
    expect(params.map(value => value.get('offset'))).toEqual(['0', '24', '24'])
  })

  it('limita la scansione automatica senza perdere il punto da cui proseguire', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({
      docs: Array.from({ length: 24 }, () => ({})),
    }))))
    vi.stubGlobal('fetch', fetchMock)
    const result = await discoverBooks(new AbortController().signal, 'it-IT')
    expect(result).toEqual({ books: [], nextOffset: 120 })
    expect(fetchMock.mock.calls.map(call => new URL(call[0]).searchParams.get('offset')))
      .toEqual(['0', '24', '48', '72', '96'])
  })

  it('si ferma appena raccoglie almeno 20 edizioni distinte, senza richieste aggiuntive', async () => {
    const isbns = [
      '9788804376316', '9788831003384', '9781520984438', '9781446108758', '9798841146032',
      '9781847941831', '9780804429573', '9788863113853', '9788804792246', '9788896838075',
      '9788899417147', '9798672609447', '9798676939182', '9788881760893', '9788804332725',
      '9788835728733', '9788858949504', '9788852080135', '9788842909385', '9788862562829',
    ]
    const docs = isbns.map((isbn, index) => ({
      key: `/works/OL${index}W`, editions: { docs: [
        { key: `/books/OL${index}M`, title: `Libro ${index}`, language: ['ita'], isbn: [isbn] },
      ] },
    }))
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ docs: [...docs, {}, {}, {}, {}] })))
    vi.stubGlobal('fetch', fetchMock)
    const result = await discoverBooks(new AbortController().signal, 'it-IT')
    expect(result.books).toHaveLength(20)
    expect(result.nextOffset).toBe(24)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('usa metadati della vera edizione italiana e non quelli dell’opera', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      docs: [{ key: '/works/OL123W', title: 'English work title', author_name: ['Una autrice'], cover_i: 99,
        first_publish_year: 1950, number_of_pages_median: 800,
        editions: { docs: [{ key: '/books/OL456M', title: 'Un libro italiano', language: ['ita'],
          isbn: ['8831003380', '9788831003384'], cover_i: 42, publisher: ['Salani'], publish_date: ['17 ottobre 2020'] }] } },
        { key: '/invalid', title: 'Non valido' }, { title: 'Senza id' }],
    })))
    vi.stubGlobal('fetch', fetchMock)
    const results = await searchBooks('libri & storie', new AbortController().signal)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      id: '/books/OL456M', workId: '/works/OL123W', title: 'Un libro italiano', author: 'Una autrice',
      cover: 'https://covers.openlibrary.org/b/id/42-L.jpg', isbn: '9788831003384',
      publisher: 'Salani', year: 2020, language: 'it',
    })

    expect(results[0].pages).toBeUndefined()
    const params = new URL(fetchMock.mock.calls[0][0]).searchParams
    expect(params.get('q')).toBe('(libri & storie) AND language:ita AND isbn:*')
    expect(params.get('lang')).toBe('it')
    expect(params.get('editions.sort')).toBe('new')
  })

  it('esclude edizioni di altre lingue o senza ISBN, senza ripiegare sull’opera', async () => {
    const editions = [
      { key: '/books/OL1M', title: 'English', language: ['eng'], isbn: ['9788831003384'] },
      { key: '/books/OL2M', title: 'Senza lingua', isbn: ['9788831003384'] },
      { key: '/books/OL3M', title: 'Senza ISBN', language: ['ita'] },
      { key: '/books/OL4M', title: 'ISBN errato', language: ['ita'], isbn: ['9788831003385'] },
    ]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      docs: editions.map((edition, index) => ({ key: `/works/OL${index}W`, title: 'Opera', editions: { docs: [edition] } })),
    }))))
    expect(await searchBooks('test', new AbortController().signal)).toEqual([])
  })

  it('cambia filtro lingua e non prende la copertina straniera se l’edizione non ne ha una', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      docs: [{ key: '/works/OL123W', cover_i: 99,
        editions: { docs: [{ key: '/books/OL456M', title: 'Un livre', language: ['fre'], isbn: ['9788831003384'] }] } }],
    })))
    vi.stubGlobal('fetch', fetchMock)
    const results = await searchBooks('roman', new AbortController().signal, 'fr-FR')
    expect(results[0]).toMatchObject({ title: 'Un livre', language: 'fr' })
    expect(results[0].cover).toBeUndefined()
    const params = new URL(fetchMock.mock.calls[0][0]).searchParams
    expect(params.get('q')).toBe('(roman) AND language:fre AND isbn:*')
    expect(params.get('lang')).toBe('fr')
  })

  it('distingue una trama assente da un errore di rete o di formato', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{}'))
      .mockResolvedValueOnce(new Response('{"description":{"value":"Una trama."}}'))
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response('{"description":12}'))
    vi.stubGlobal('fetch', fetchMock)
    const signal = new AbortController().signal
    expect(await getDescription('/works/OL123W', signal)).toBeUndefined()
    expect(await getDescription('/works/OL123W', signal)).toBe('Una trama.')
    await expect(getDescription('/works/OL123W', signal)).rejects.toThrow('caricare')
    await expect(getDescription('/works/OL123W', signal)).rejects.toThrow('formato')
    await expect(getDescription('/works/../../invalid', signal)).rejects.toThrow('Identificativo')
  })

  it('segnala esplicitamente le risposte di ricerca non valide', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')))
    await expect(searchBooks('test', new AbortController().signal)).rejects.toThrow('risposta non valida')
  })

  it('preferisce la trama dell’edizione e consulta l’opera solo quando manca', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"description":"Trama italiana."}'))
      .mockResolvedValueOnce(new Response('{}'))
      .mockResolvedValueOnce(new Response('{"description":"Trama dell’opera."}'))
    vi.stubGlobal('fetch', fetchMock)
    const signal = new AbortController().signal
    expect(await getDescription('/books/OL456M', signal, '/works/OL123W')).toBe('Trama italiana.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await getDescription('/books/OL456M', signal, '/works/OL123W')).toBe('Trama dell’opera.')
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      'https://openlibrary.org/books/OL456M.json',
      'https://openlibrary.org/books/OL456M.json',
      'https://openlibrary.org/works/OL123W.json',
    ])
  })

  it('cerca il campo ISBN, verifica il codice dell’edizione e non applica il filtro lingua', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      docs: [{ key: '/works/OL123W', author_name: ['Un autore'],
        editions: { docs: [
          { key: '/books/OL1M', title: 'Altra edizione', language: ['fre'], isbn: ['9781847941831'] },
          { key: '/books/OL2M', title: 'Edizione esatta', language: ['ita'], isbn: ['9781847941831', '9788804376316'] },
        ] } }],
    })))
    vi.stubGlobal('fetch', fetchMock)
    const results = await searchBooks('ISBN-10: 8804-37631-7', new AbortController().signal, 'fr-FR')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ id: '/books/OL2M', title: 'Edizione esatta', isbn: '9788804376316', language: 'it' })
    const query = new URL(fetchMock.mock.calls[0][0]).searchParams.get('q')
    expect(query).toBe('isbn:8804376317')
    expect(query).not.toContain('language:')
  })

  it('non inventa la lingua mancante e non sostituisce un ISBN assente con altre edizioni', async () => {
    const response = () => new Response(JSON.stringify({
      docs: [{ key: '/works/OL123W', editions: { docs: [
        { key: '/books/OL2M', title: 'Edizione senza lingua', isbn: ['8804376317'] },
      ] } }],
    }))
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response))
    const signal = new AbortController().signal
    const result = await searchBooks('978-88-043-7631-6', signal)
    expect(result[0]).toMatchObject({ id: '/books/OL2M', isbn: '8804376317' })
    expect(result[0].language).toBeUndefined()
    expect(await searchBooks('9781847941831', signal)).toEqual([])
  })

  it.each(['9788804376317', 'ISBN: abc'])('rifiuta %s prima di contattare il catalogo', async query => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(searchBooks(query, new AbortController().signal)).rejects.toThrow('ISBN non valido')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('riprova con l’ISBN equivalente anche in Open Library mantenendo la corrispondenza esatta', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"docs":[]}'))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        docs: [{ key: '/works/OL123W', editions: { docs: [
          { key: '/books/OL1M', title: 'Altra edizione', isbn: ['9788804376316'] },
          { key: '/books/OL2M', title: 'I fratelli Karamazov', isbn: ['8863113858'] },
        ] } }],
      })))
    vi.stubGlobal('fetch', fetchMock)
    const result = await searchBooks('978-8863113853', new AbortController().signal)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: '/books/OL2M', isbn: '8863113858' })
    expect(fetchMock.mock.calls.map(call => new URL(call[0]).searchParams.get('q')))
      .toEqual(['isbn:9788863113853', 'isbn:8863113858'])
  })
})
