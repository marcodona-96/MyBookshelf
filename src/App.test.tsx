import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import { books, parseLibrary, STORAGE_KEY } from './books'
import { CATALOG_LOCALE_KEY } from './catalog'
import { discoverBooks } from './api'
import type { CatalogPage } from './api'

vi.mock('./api', async importOriginal => ({
  ...await importOriginal<typeof import('./api')>(),
  discoverBooks: vi.fn(),
}))

beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', '')
  vi.mocked(discoverBooks).mockReset().mockResolvedValue({ books })
  localStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('PointerEvent', MouseEvent)
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  Element.prototype.scrollIntoView = () => {}
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', '') },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open') },
  })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

function selectOption(label: string, option: string) {
  fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'ArrowDown' })
  fireEvent.click(screen.getByRole('option', { name: option }))
}

describe('flusso lettore', () => {
  it('nasconde il pulsante e chiude le istruzioni quando il browser conferma l’installazione', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Installa app' }))
    expect(screen.getByRole('button', { name: 'Chiudi istruzioni' })).toBeTruthy()
    fireEvent(window, new Event('appinstalled'))
    expect(screen.queryByRole('button', { name: 'Installa app' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Chiudi istruzioni' })).toBeNull()
  })

  it('non propone l’installazione quando l’app è aperta in modalità autonoma', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(display-mode: standalone)' }))
    render(<App />)
    expect(screen.queryByRole('button', { name: 'Installa app' })).toBeNull()
  })

  it('aggiunge un libro senza ISBN con copertina locale e ne modifica i dati dopo il riavvio', async () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
    const image = new File([Uint8Array.from(atob(png), char => char.charCodeAt(0))], 'copertina.png', { type: 'image/png' })
    vi.setSystemTime(new Date(2024, 2, 1, 23, 30))
    const { unmount } = render(<App />)
    const openLibrary = () => fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' }))
      .getByRole('button', { name: /La mia libreria/ }))

    openLibrary()
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi libro manualmente' }))
    fireEvent.change(screen.getByLabelText('Titolo'), { target: { value: 'Le cronache del borgo' } })
    fireEvent.change(screen.getByLabelText('Autore'), { target: { value: 'Un autore locale' } })
    fireEvent.change(screen.getByLabelText('Editore'), { target: { value: 'Tipografia' } })
    fireEvent.change(screen.getByLabelText('Numero di pagine'), { target: { value: '144' } })
    fireEvent.change(screen.getByLabelText('Copertina'), { target: { files: [image] } })
    fireEvent.change(screen.getByLabelText('Scaffale'), { target: { value: 'reading' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salva libro' }))
    await screen.findByAltText('Copertina di Le cronache del borgo')
    const [saved] = Object.values(parseLibrary(localStorage.getItem(STORAGE_KEY)))
    expect(saved).toMatchObject({
      shelf: 'reading', startedOn: '2024-03-01',
      book: { title: 'Le cronache del borgo', author: 'Un autore locale', publisher: 'Tipografia', pages: 144, cover: `data:image/png;base64,${png}` },
    })
    expect(saved.book).not.toHaveProperty('isbn')

    unmount()
    render(<App />)
    openLibrary()
    fireEvent.click(screen.getByRole('button', { name: 'Apri Le cronache del borgo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Modifica libro' }))
    fireEvent.change(screen.getByLabelText('ISBN'), { target: { value: '978-88-310-0338-5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salva libro' }))
    expect(screen.getByRole('alert').textContent).toContain('ISBN-10 o ISBN-13 valido')
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[saved.book.id]).toEqual(saved)
    fireEvent.change(screen.getByLabelText('ISBN'), { target: { value: '978-88-310-0338-4' } })
    fireEvent.click(screen.getByLabelText('Rimuovi la copertina attuale'))
    fireEvent.click(screen.getByRole('button', { name: 'Salva libro' }))
    expect(within(screen.getByRole('dialog')).getByText('ISBN 9788831003384')).toBeTruthy()
    const updated = parseLibrary(localStorage.getItem(STORAGE_KEY))[saved.book.id]
    expect(updated).toMatchObject({ shelf: 'reading', startedOn: '2024-03-01', book: { isbn: '9788831003384' } })
    expect(updated.book).not.toHaveProperty('cover')
  })

  it('mantiene modificabile il genere dopo la selezione e riaprendo la scheda', async () => {
    const [first, second, classified] = books
    vi.mocked(discoverBooks).mockResolvedValue({
      books: [{ ...first, genre: 'Dal catalogo' }, { ...second, genre: '' }, { ...classified, genre: 'Biografia' }],
    })
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      [second.id]: { book: { ...second, genre: '' }, shelf: 'read', progress: 100, rating: 0 },
    }))
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Apri ${first.title}` }))
    selectOption('Genere del libro', 'Fantasy')
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[first.id]).toBeUndefined()
    selectOption('Fai spazio a una nuova storia', 'Letti')
    expect(screen.getByRole('combobox', { name: 'Genere del libro' }).textContent).toBe('Fantasy')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${second.title}` }))
    selectOption('Genere del libro', 'Thriller')
    expect(screen.getByRole('combobox', { name: 'Genere del libro' }).textContent).toBe('Thriller')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${second.title}` }))
    expect(screen.getByRole('combobox', { name: 'Genere del libro' }).textContent).toBe('Thriller')
    selectOption('Genere del libro', 'Fantasy')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${classified.title}` }))
    expect(screen.getByRole('combobox', { name: 'Genere del libro' }).textContent).toBe('Biografia')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    const library = parseLibrary(localStorage.getItem(STORAGE_KEY))
    for (const book of [first, second]) expect(library[book.id].book.genre).toBe('Fantasy')
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'Statistiche' }))
    expect(screen.getByText('Fantasy').closest('li')?.textContent).toBe('Fantasy2')
  })

  it('mostra la copertina fittizia solo quando quella reale manca o non si carica', async () => {
    render(<App />)
    const card = (await screen.findByRole('button', { name: `Apri ${books[0].title}` })).closest('.book-card')!
    const cover = card.querySelector('img')!
    expect(card.querySelector('.cover-fallback')).toBeNull()
    expect(cover.closest('.book-cover')).toBeNull()
    fireEvent.error(cover)
    expect(card.querySelector('.cover-fallback')).toBeTruthy()
  })

  it('blocca lo sfondo e ripristina posizione e stili alla chiusura del dialogo', async () => {
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(350)
    document.body.style.position = 'relative'
    document.documentElement.style.overflow = 'auto'
    try {
      render(<App />)
      fireEvent.click(await screen.findByRole('button', { name: `Apri ${books[0].title}` }))
      expect(document.body.style.position).toBe('fixed')
      expect(document.body.style.top).toBe('-350px')
      expect(document.documentElement.style.overflow).toBe('hidden')
      fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: false, cancelable: true }))
      expect(document.body.style.position).toBe('relative')
      expect(document.body.style.top).toBe('')
      expect(document.documentElement.style.overflow).toBe('auto')
      expect(window.scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 350, behavior: 'instant' })
    } finally {
      document.body.style.removeProperty('position')
      document.documentElement.style.removeProperty('overflow')
    }
  })

  it('apre i menu con la tastiera e permette di chiuderli senza modificare la selezione', async () => {
    render(<App />)
    const locale = screen.getByRole('combobox', { name: 'Lingua dei libri' })
    locale.focus()
    fireEvent.keyDown(locale, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'Français' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    expect(locale.textContent).toBe('Italiano')
    fireEvent.click(await screen.findByRole('button', { name: `Apri ${books[0].title}` }))
    const shelf = screen.getByRole('combobox', { name: 'Fai spazio a una nuova storia' })
    fireEvent.keyDown(shelf, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'In lettura' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('aggiunge, aggiorna progresso, completa, valuta e ripristina dopo un riavvio', async () => {
    const { unmount } = render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Aggiungi ${books[0].title} a Da leggere` }))
    fireEvent.click(await screen.findByRole('button', { name: `Apri ${books[0].title}` }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(books[0].description!)).toBeTruthy()
    selectOption('Nella tua libreria', 'In lettura')
    fireEvent.change(within(dialog).getByRole('slider'), { target: { value: '63' } })
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[books[0].id].progress).toBe(63)
    fireEvent.click(within(dialog).getByRole('button', { name: 'L’ho finito' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '4 stelle' }))
    unmount()
    render(<App />)
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'La mia libreria 1' }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${books[0].title}` }))
    expect(screen.getByRole('combobox', { name: 'Nella tua libreria' }).textContent).toContain('Letti')
    expect(screen.getByRole('button', { name: '4 stelle' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Rimuovi dalla libreria' }))
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))).toEqual({})
  })

  it('salva le date automaticamente, registra la fine e aggiorna le statistiche dopo una rimozione', async () => {
    vi.setSystemTime(new Date(2024, 2, 1, 23, 30))
    const book = books[0]
    const { unmount } = render(<App />)
    const mobileStats = () => within(screen.getByRole('navigation', { name: 'Navigazione mobile' })).getByRole('button', { name: 'Statistiche' })
    fireEvent.click(mobileStats())
    expect(screen.getByText('Nessun libro letto con un genere noto.')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'Esplora' }))
    fireEvent.click(await screen.findByRole('button', { name: `Aggiungi ${book.title} a Da leggere` }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${book.title}` }))
    expect(screen.queryByLabelText('Inizio lettura')).toBeNull()
    expect(screen.queryByLabelText('Fine lettura')).toBeNull()
    selectOption('Nella tua libreria', 'In lettura')
    expect(screen.getByLabelText<HTMLInputElement>('Inizio lettura').value).toBe('2024-03-01')
    expect(screen.queryByLabelText('Fine lettura')).toBeNull()
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[book.id].startedOn).toBe('2024-03-01')
    fireEvent.change(screen.getByLabelText('Inizio lettura'), { target: { value: '2024-02-28' } })
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[book.id].startedOn).toBe('2024-02-28')
    fireEvent.click(screen.getByRole('button', { name: 'L’ho finito' }))
    fireEvent.change(screen.getByLabelText('Fine lettura'), { target: { value: '2024-02-27' } })
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain('non può precedere')
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[book.id]).toMatchObject({ shelf: 'read', finishedOn: '2024-03-01' })
    unmount()

    render(<App />)
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'Statistiche' }))
    expect(screen.getByRole('heading', { name: 'Statistiche di lettura' })).toBeTruthy()
    expect(screen.getByText('112')).toBeTruthy()
    expect(screen.getByRole('meter', { name: 'marzo' }).getAttribute('value')).toBe('1')
    expect(screen.getByText('Narrativa')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Vai allo scaffale Letti' }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${book.title}` }))
    expect(screen.getByLabelText<HTMLInputElement>('Inizio lettura').value).toBe('2024-02-28')
    expect(screen.getByLabelText<HTMLInputElement>('Fine lettura').value).toBe('2024-03-01')
    fireEvent.click(screen.getByRole('button', { name: 'Rimuovi data di inizio' }))
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[book.id]).not.toHaveProperty('startedOn')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(mobileStats())
    expect(screen.queryByText('112')).toBeNull()
    expect(screen.getByRole('meter', { name: 'marzo' }).getAttribute('value')).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'Vai allo scaffale Letti' }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${book.title}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Rimuovi data di fine' }))
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[book.id]).toMatchObject({ shelf: 'read' })
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[book.id]).not.toHaveProperty('finishedOn')
  })

  it('lascia vuota la data di fine se il libro non era in lettura', async () => {
    const [first, second] = books
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Apri ${first.title}` }))
    selectOption('Fai spazio a una nuova storia', 'Letti')
    expect(screen.getByLabelText<HTMLInputElement>('Fine lettura').value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(screen.getByRole('button', { name: `Aggiungi ${second.title} a Da leggere` }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${second.title}` }))
    selectOption('Nella tua libreria', 'Letti')
    const library = parseLibrary(localStorage.getItem(STORAGE_KEY))
    for (const book of [first, second]) {
      expect(library[book.id]).toMatchObject({ shelf: 'read', progress: 100 })
      expect(library[book.id]).not.toHaveProperty('finishedOn')
    }
  })

  it('ordina i libri della libreria per valutazione, con i non valutati in fondo', async () => {
    const [first, second, third] = books
    const { unmount } = render(<App />)
    for (const book of [first, second, third]) {
      fireEvent.click(await screen.findByRole('button', { name: `Aggiungi ${book.title} a Da leggere` }))
    }
    fireEvent.click(screen.getByRole('button', { name: `Apri ${first.title}` }))
    selectOption('Nella tua libreria', 'Letti')
    fireEvent.click(screen.getByRole('button', { name: '5 stelle' }))
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(screen.getByRole('button', { name: `Apri ${second.title}` }))
    selectOption('Nella tua libreria', 'Letti')
    fireEvent.click(screen.getByRole('button', { name: '3 stelle' }))
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'La mia libreria 3' }))
    selectOption('Ordina libri', 'Valutazione più alta')

    const cardTitles = () => [...document.querySelectorAll('.book-grid .book-title')].map(button => button.textContent)
    await waitFor(() => expect(cardTitles()).toEqual([first.title, second.title, third.title]))
    unmount()
  })

  it('compila la data di inizio aggiungendo direttamente in In lettura e conserva una data già inserita', async () => {
    vi.setSystemTime(new Date(2024, 2, 1, 23, 30))
    const book = books[0]
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Apri ${book.title}` }))
    selectOption('Fai spazio a una nuova storia', 'In lettura')
    expect(screen.getByLabelText<HTMLInputElement>('Inizio lettura').value).toBe('2024-03-01')
    fireEvent.change(screen.getByLabelText('Inizio lettura'), { target: { value: '2024-02-28' } })
    selectOption('Nella tua libreria', 'Da leggere')
    expect(screen.queryByLabelText('Inizio lettura')).toBeNull()
    selectOption('Nella tua libreria', 'In lettura')
    expect(screen.getByLabelText<HTMLInputElement>('Inizio lettura').value).toBe('2024-02-28')
  })

  it('conserva una fine già inserita senza aggiungere un inizio successivo alla fine', async () => {
    vi.setSystemTime(new Date(2024, 2, 1, 23, 30))
    const book = books[0]
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Apri ${book.title}` }))
    selectOption('Fai spazio a una nuova storia', 'Letti')
    fireEvent.change(screen.getByLabelText('Fine lettura'), { target: { value: '2024-01-19' } })
    selectOption('Nella tua libreria', 'In lettura')
    expect(screen.getByLabelText<HTMLInputElement>('Inizio lettura').value).toBe('')
    expect(screen.queryByLabelText('Fine lettura')).toBeNull()
    selectOption('Nella tua libreria', 'Letti')
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))[book.id]).toMatchObject({ shelf: 'read', finishedOn: '2024-01-19' })
  })

  it('non sovrascrive i dati illeggibili', async () => {
    localStorage.setItem(STORAGE_KEY, 'dati corrotti')
    render(<App />)
    expect(screen.getByRole('alert').textContent).toContain('non verranno sovrascritti')
    fireEvent.click(await screen.findByRole('button', { name: `Aggiungi ${books[0].title} a Da leggere` }))
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dati corrotti')
    expect(screen.getByRole('status').textContent).toContain('proteggere')
  })

  it('se il salvataggio fallisce non mostra il libro come aggiunto', async () => {
    render(<App />)
    await screen.findByRole('button', { name: `Aggiungi ${books[0].title} a Da leggere` })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('QuotaExceededError') })
    fireEvent.click(screen.getByRole('button', { name: `Aggiungi ${books[0].title} a Da leggere` }))
    expect(screen.getByRole('alert').textContent).toContain('non è stata salvata')
    expect(screen.getByRole('button', { name: `Aggiungi ${books[0].title} a Da leggere` })).toBeTruthy()
  })

  it('mostra un errore italiano, riprova la ricerca e salva la trama caricata', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        docs: [{ key: '/works/OL123W', author_name: ['Una autrice'],
          editions: { docs: [{ key: '/books/OL456M', title: 'Un viaggio nuovo', language: ['ita'],
            isbn: ['9788831003384'], publisher: ['Salani'] }] } }],
      })))
      .mockResolvedValueOnce(new Response('{"description":"Una storia da scoprire."}')))
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'Un viaggio nuovo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cerca nel catalogo' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Controlla la rete')
    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Apri Un viaggio nuovo' }))
    expect(await screen.findByText('Una storia da scoprire.')).toBeTruthy()
    selectOption('Fai spazio a una nuova storia', 'Da leggere')
    const saved = parseLibrary(localStorage.getItem(STORAGE_KEY))['/books/OL456M'].book
    expect(saved).toMatchObject({ description: 'Una storia da scoprire.', isbn: '9788831003384', workId: '/works/OL123W' })
    expect(screen.queryByRole('link', { name: /Cerca nelle librerie/ })).toBeNull()
    expect(screen.getByRole('dialog').querySelector('.detail-isbn')?.textContent).toBe('ISBN 9788831003384 · IT')
  })

  it('ripete la ricerca cambiando lingua e mantiene la scelta dopo il riavvio', async () => {
    const response = (language: string, title: string) => new Response(JSON.stringify({
      docs: [{ key: '/works/OL123W', author_name: ['Una autrice'],
        editions: { docs: [{ key: language === 'ita' ? '/books/OL456M' : '/books/OL789M',
          title, language: [language], isbn: ['9788831003384'] }] } }],
    }))
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response('ita', 'Edizione italiana'))
      .mockResolvedValueOnce(response('fre', 'Édition française'))
    vi.stubGlobal('fetch', fetchMock)
    const { unmount } = render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'romanzo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cerca nel catalogo' }))
    expect(await screen.findByRole('button', { name: 'Apri Edizione italiana' })).toBeTruthy()
    selectOption('Lingua dei libri', 'Français')
    expect(await screen.findByRole('button', { name: 'Apri Édition française' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Apri Edizione italiana' })).toBeNull()
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('q')).toContain('language:fre')
    expect(localStorage.getItem(CATALOG_LOCALE_KEY)).toBe('fr-FR')
    unmount()
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Lingua dei libri' }).textContent).toBe('Français')
  })

  it('mantiene l’inglese salvato come Stati Uniti e propone una sola opzione inglese', async () => {
    localStorage.setItem(CATALOG_LOCALE_KEY, 'en-US')
    render(<App />)
    const locale = screen.getByRole('combobox', { name: 'Lingua dei libri' })
    expect(locale.textContent).toBe('English')
    await screen.findByRole('button', { name: `Apri ${books[0].title}` })
    fireEvent.keyDown(locale, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option', { name: /English/ }).map(option => option.textContent)).toEqual(['English'])
  })

  it('mostra il selettore solo nel catalogo e conserva la preferenza dopo la navigazione', async () => {
    const book = { ...books[0], isbn: '9788863113853' }
    vi.mocked(discoverBooks).mockResolvedValue({ books: [book] })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"docs":[]}')))
    render(<App />)
    await screen.findByRole('button', { name: `Aggiungi ${book.title} a Da leggere` })
    expect(within(screen.getByRole('region', { name: /Esplora il catalogo/ })).getByRole('combobox', { name: 'Lingua dei libri' })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: /Esplora il catalogo/ })).getByRole('search')).toBeTruthy()
    selectOption('Lingua dei libri', 'Français')
    fireEvent.click(await screen.findByRole('button', { name: `Aggiungi ${book.title} a Da leggere` }))
    const navigation = screen.getByRole('navigation', { name: 'Navigazione principale' })
    fireEvent.click(within(navigation).getByRole('button', { name: 'La mia libreria 1' }))
    expect(screen.queryByRole('combobox', { name: 'Lingua dei libri' })).toBeNull()
    expect(within(screen.getByRole('region', { name: /La mia libreria/ })).getByRole('search')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: `Apri ${book.title}` }))
    expect(screen.queryByRole('link', { name: /Cerca nelle librerie/ })).toBeNull()
    expect(localStorage.getItem(CATALOG_LOCALE_KEY)).toBe('fr-FR')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    for (const name of ['In lettura 0', 'Da leggere 1', 'Letti 0']) {
      fireEvent.click(within(screen.getByRole('navigation', { name: 'Scaffali' })).getByRole('button', { name }))
      expect(screen.queryByRole('combobox', { name: 'Lingua dei libri' })).toBeNull()
    }
    fireEvent.click(within(navigation).getByRole('button', { name: 'Esplora' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'romanzo' } })
    fireEvent.submit(screen.getByRole('search'))
    expect(screen.getByRole('combobox', { name: 'Lingua dei libri' }).textContent).toBe('Français')
    expect(within(screen.getByRole('region', { name: /Risultati per/ })).getByRole('combobox', { name: 'Lingua dei libri' })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: /Risultati per/ })).getByRole('search')).toBeTruthy()
    await screen.findByText(/Nessuna edizione con ISBN nella lingua scelta/)
    expect(new URL(vi.mocked(fetch).mock.calls[0][0] as string).searchParams.get('q')).toContain('language:fre')
  })

  it('con Google Books sostituisce i cinque vecchi risultati con le edizioni della nuova ricerca', async () => {
    vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', 'test-only-key')
    const isbns = ['9788804376316', '9788831003384', '9781520984438', '9781446108758', '9798841146032', '9781847941831']
    const response = (prefix: string, count: number) => new Response(JSON.stringify({
      totalItems: count,
      items: isbns.slice(0, count).map((isbn, index) => ({
        id: `${prefix}${index}`,
        volumeInfo: {
          title: prefix === 'new' ? 'I fratelli Karamazov' : `Libro precedente ${index + 1}`,
          authors: ['Autore di prova'], language: 'it', printType: 'BOOK',
          publisher: `Editore di prova ${index + 1}`, description: 'Trama di prova.',
          industryIdentifiers: [{ type: 'ISBN_13', identifier: isbn }],
        },
        saleInfo: { isEbook: false },
      })),
    }))
    const fetchMock = vi.fn().mockResolvedValueOnce(response('old', 5)).mockResolvedValueOnce(response('new', 6))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    expect(screen.queryByText('Catalogo limitato · Open Library')).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'prima ricerca' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cerca nel catalogo' }))
    expect(await screen.findAllByRole('button', { name: /^Apri Libro precedente/ })).toHaveLength(5)
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'i fratelli karamazov' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cerca nel catalogo' }))
    expect(screen.queryByRole('button', { name: 'Apri Libro precedente 1' })).toBeNull()
    expect(await screen.findAllByRole('button', { name: 'Apri I fratelli Karamazov' })).toHaveLength(6)
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('q')).toBe('i fratelli karamazov')
    expect(screen.getByText('DAL CATALOGO GOOGLE BOOKS')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Apri I fratelli Karamazov' })[0])
    selectOption('Fai spazio a una nuova storia', 'Da leggere')
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))['google:new0'].book).toMatchObject({
      publisher: 'Editore di prova 1', isbn: isbns[0], description: 'Trama di prova.',
    })
    expect(screen.getByRole('link', { name: 'Fonte: Google Books' })).toBeTruthy()
  })

  it('dichiara il catalogo limitato senza chiave e mostra gli errori di quota senza risultati precedenti', async () => {
    const { unmount } = render(<App />)
    expect(screen.getByText('Catalogo limitato · Open Library')).toBeTruthy()
    unmount()
    vi.stubEnv('VITE_GOOGLE_BOOKS_API_KEY', 'test-only-key')
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'i fratelli karamazov' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cerca nel catalogo' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Quota Google Books esaurita')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.queryAllByRole('article')).toHaveLength(0)
  })

  it('cerca per ISBN con Invio, mostra l’edizione esatta e la ritrova nello scaffale locale', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      docs: [{ key: '/works/OL123W', author_name: ['An author'], editions: { docs: [
        { key: '/books/OL456M', title: 'The exact edition', language: ['eng'], isbn: ['9788804376316'] },
      ] } }],
    })))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    const input = screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' })
    fireEvent.change(input, { target: { value: 'ISBN-13: 978-88-043-7631-6' } })
    fireEvent.submit(screen.getByRole('search'))
    expect(await screen.findByRole('button', { name: 'Apri The exact edition' })).toBeTruthy()
    expect(screen.getByText('ISBN 9788804376316')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /^Risultati per ISBN 9788804376316\b/ })).toBeTruthy()
    expect(screen.getByText(/Ricerca dell’edizione esatta per ISBN, senza filtro lingua/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi The exact edition a Da leggere' }))
    expect(parseLibrary(localStorage.getItem(STORAGE_KEY))['/books/OL456M'].book.language).toBe('en')
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'La mia libreria 1' }))
    fireEvent.change(input, { target: { value: '8804-37631-7' } })
    expect(screen.getByRole('button', { name: 'Apri The exact edition' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('mantiene l’aggiunta manuale subito dopo gli ultimi risultati, anche caricando altre pagine', async () => {
    const page = (id: number, title: string, isbn: string) => new Response(JSON.stringify({
      numFound: 2,
      docs: [{ key: `/works/OL${id}W`, editions: { docs: [
        { key: `/books/OL${id}M`, title, language: ['ita'], isbn: [isbn] },
      ] } }],
    }))
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(page(1, 'Primo risultato', '9788804376316'))
      .mockResolvedValueOnce(page(2, 'Secondo risultato', '9788831003384')))
    render(<App />)
    await screen.findByRole('button', { name: `Apri ${books[0].title}` })
    expect(screen.queryByRole('button', { name: 'Aggiungi libro manualmente' })).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'romanzo' } })
    fireEvent.submit(screen.getByRole('search'))

    const first = (await screen.findByRole('button', { name: 'Apri Primo risultato' })).closest('article')
    const grid = screen.getByRole('region', { name: /Risultati per/ }).querySelector<HTMLDivElement>('div.book-grid')!
    const addButton = within(grid).getByRole('button', { name: 'Aggiungi libro manualmente' })
    expect([...grid.children]).toEqual([first, addButton])

    fireEvent.click(screen.getByRole('button', { name: 'Carica altri libri' }))
    const second = (await screen.findByRole('button', { name: 'Apri Secondo risultato' })).closest('article')
    expect([...grid.children]).toEqual([first, second, addButton])
    expect(screen.getByText(/^2 edizioni · Catalogo/)).toBeTruthy()
    fireEvent.click(addButton)
    const dialog = screen.getByRole('dialog', { name: 'Aggiungi libro manualmente' })
    expect(within(dialog).getByLabelText('Titolo')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annulla' }))
    expect(grid.lastElementChild).toBe(addButton)
  })

  it('mostra l’aggiunta manuale come unica scheda quando la ricerca non restituisce libri', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"docs":[]}')))
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' }), { target: { value: 'titolo assente' } })
    fireEvent.submit(screen.getByRole('search'))
    await screen.findByRole('heading', { name: 'Nessun libro in questa pagina' })

    const grid = screen.getByRole('region', { name: /Risultati per/ }).querySelector<HTMLDivElement>('div.book-grid')!
    expect([...grid.children]).toEqual([within(grid).getByRole('button', { name: 'Aggiungi libro manualmente' })])
  })

  it('mostra l’aggiunta manuale sotto la griglia della libreria, fuori dai risultati', async () => {
    const book = books[0]
    vi.mocked(discoverBooks).mockResolvedValue({ books: [book] })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Aggiungi ${book.title} a Da leggere` }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' }))
      .getByRole('button', { name: 'La mia libreria 1' }))

    const region = screen.getByRole('region', { name: /La mia libreria/ })
    const grid = within(region).getByRole('article').parentElement!
    const addButton = screen.getByRole('button', { name: 'Aggiungi libro manualmente' })
    expect(grid.nextElementSibling).toBe(addButton)

    fireEvent.click(addButton)
    expect(screen.getByRole('dialog', { name: 'Aggiungi libro manualmente' })).toBeTruthy()
  })

  it('limita la ricerca negli scaffali ai libri salvati, senza chiamate online anche con Invio o lente', async () => {
    const first = { ...books[0], isbn: '9788863113853' }
    const second = { ...books[1], isbn: '9781847941831' }
    vi.mocked(discoverBooks).mockResolvedValue({ books: [first, second] })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Aggiungi ${first.title} a Da leggere` }))
    fireEvent.click(screen.getByRole('button', { name: `Aggiungi ${second.title} a Da leggere` }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'La mia libreria 2' }))
    const input = screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' })
    fireEvent.change(input, { target: { value: first.author } })
    expect(screen.getByRole('button', { name: `Apri ${first.title}` })).toBeTruthy()
    expect(screen.queryByRole('button', { name: `Apri ${second.title}` })).toBeNull()
    fireEvent.submit(screen.getByRole('search'))
    fireEvent.click(screen.getByRole('button', { name: 'Cerca nella libreria' }))
    expect(screen.getByRole('heading', { name: /La mia libreria/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Cerca.*catalogo online/ })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '8863113858' } })
    expect(screen.getByRole('button', { name: `Apri ${first.title}` })).toBeTruthy()
    fireEvent.change(input, { target: { value: 'Non presente' } })
    fireEvent.submit(screen.getByRole('search'))
    expect(screen.getByRole('button', { name: 'Cancella filtro' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancella filtro' }))
    expect(screen.getAllByRole('article')).toHaveLength(2)
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Scaffali' })).getByRole('button', { name: 'Da leggere 2' }))
    fireEvent.change(input, { target: { value: second.title } })
    fireEvent.submit(screen.getByRole('search'))
    expect(screen.getByRole('button', { name: `Apri ${second.title}` })).toBeTruthy()
    expect(screen.queryByRole('button', { name: `Apri ${first.title}` })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('segnala un ISBN errato senza richieste di rete e permette di correggerlo', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    const input = screen.getByRole('textbox', { name: 'Cerca per titolo, autore o ISBN' })
    fireEvent.change(input, { target: { value: '9788804376317' } })
    fireEvent.submit(screen.getByRole('search'))
    expect((await screen.findByRole('alert')).textContent).toContain('ISBN non valido')
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Correggi ISBN' }))
    expect(document.activeElement).toBe(input)
  })

  it('carica altre pagine senza duplicati, conserva i libri dopo un errore e riprova la stessa pagina', async () => {
    const first = { ...books[0], isbn: '9788863113853' }
    const second = { ...books[1], isbn: '9781847941831' }
    const duplicate = { ...first, id: 'another-id', isbn: '8863113858' }
    vi.mocked(discoverBooks)
      .mockResolvedValueOnce({ books: [first], nextOffset: 20 })
      .mockRejectedValueOnce(new Error('Catalogo temporaneamente indisponibile.'))
      .mockResolvedValueOnce({ books: [duplicate, second] })
    render(<App />)
    await screen.findByRole('button', { name: `Apri ${first.title}` })
    fireEvent.click(screen.getByRole('button', { name: 'Carica altri libri' }))
    expect((await screen.findByRole('alert')).textContent).toContain('già caricati restano disponibili')
    expect(screen.getByRole('button', { name: `Apri ${first.title}` })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }))
    await screen.findByRole('button', { name: `Apri ${second.title}` })
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Carica altri libri' })).toBeNull()
    expect(vi.mocked(discoverBooks).mock.calls.map(call => call.slice(1))).toEqual([
      ['it-IT', 'Tutti', 0], ['it-IT', 'Tutti', 20], ['it-IT', 'Tutti', 20],
    ])
  })

  it('interroga il catalogo per genere e lingua, riparte dalla prima pagina e ignora risposte vecchie', async () => {
    let resolveOld!: (page: CatalogPage) => void
    const italian = { ...books[0], title: 'Fantasy italiano' }
    const french = { ...books[1], title: 'Un livre français' }
    vi.mocked(discoverBooks)
      .mockResolvedValueOnce({ books: [italian], nextOffset: 20 })
      .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
      .mockResolvedValueOnce({ books: [french] })
    render(<App />)
    await screen.findByRole('button', { name: `Apri ${italian.title}` })
    fireEvent.click(screen.getByRole('button', { name: 'Carica altri libri' }))
    await waitFor(() => expect(discoverBooks).toHaveBeenCalledTimes(2))
    const oldSignal = vi.mocked(discoverBooks).mock.calls[1][0]
    selectOption('Lingua dei libri', 'Français')
    await screen.findByRole('button', { name: `Apri ${french.title}` })
    expect(oldSignal.aborted).toBe(true)
    resolveOld({ books: [italian] })
    await waitFor(() => expect(screen.queryByRole('button', { name: `Apri ${italian.title}` })).toBeNull())
    vi.mocked(discoverBooks).mockResolvedValueOnce({ books: [{ ...french, title: 'Fantasy français' }] })
    fireEvent.click(screen.getByRole('button', { name: 'Fantasy' }))
    await screen.findByRole('button', { name: 'Apri Fantasy français' })
    expect(vi.mocked(discoverBooks).mock.calls.at(-1)?.slice(1)).toEqual(['fr-FR', 'Fantasy', 0])
    expect(screen.queryByRole('button', { name: `Apri ${french.title}` })).toBeNull()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'Esplora' }))
    await waitFor(() => expect(vi.mocked(discoverBooks).mock.calls.at(-1)?.slice(1)).toEqual(['fr-FR', 'Tutti', 0]))
    await screen.findByRole('button', { name: `Apri ${books[0].title}` })
    const calls = vi.mocked(discoverBooks).mock.calls.length
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'Esplora' }))
    await waitFor(() => expect(discoverBooks).toHaveBeenCalledTimes(calls + 1))
    await screen.findByRole('button', { name: `Apri ${books[0].title}` })
  })

  it('permette di proseguire anche quando una pagina non contiene edizioni valide', async () => {
    vi.mocked(discoverBooks)
      .mockResolvedValueOnce({ books: [], nextOffset: 20 })
      .mockResolvedValueOnce({ books: [books[0]] })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Carica altri libri' }))
    await screen.findByRole('button', { name: `Apri ${books[0].title}` })
    expect(screen.queryByRole('button', { name: 'Carica altri libri' })).toBeNull()
  })

  it('nasconde nota introduttiva e ISBN in Esplora, mantenendo editore e ISBN nella scheda e nella libreria', async () => {
    const book = { ...books[0], isbn: '9788863113853', publisher: 'Editore di prova' }
    vi.mocked(discoverBooks).mockResolvedValue({ books: [book, { ...books[1], isbn: '9781847941831' }] })
    render(<App />)
    await screen.findByRole('button', { name: `Apri ${book.title}` })
    expect(screen.queryByText(/Sfoglia i generi o carica altri libri/)).toBeNull()
    expect(screen.queryByText(/ISBN 9788863113853/)).toBeNull()
    expect(screen.queryByText(/ISBN 9781847941831/)).toBeNull()
    expect(screen.getByText('Editore di prova')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: `Apri ${book.title}` }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('ISBN 9788863113853')).toBeTruthy()
    selectOption('Fai spazio a una nuova storia', 'Da leggere')
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi scheda' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigazione principale' })).getByRole('button', { name: 'La mia libreria 1' }))
    expect(screen.getByText('ISBN 9788863113853')).toBeTruthy()
  })
})
