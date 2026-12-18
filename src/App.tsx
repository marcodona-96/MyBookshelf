import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookCheck, BookHeart, BookMarked,
  BookOpen, Bookmark, Check, ChevronDown, Compass, ExternalLink, Flower2, Globe2, Heart,
  LibraryBig, LoaderCircle, Plus, Search, Sparkles, Star, Trash2, WifiOff, X,
} from 'lucide-react'
import { filterBooks, mergeCatalogBooks, parseLibrary, setBookShelf, shelfLabels, STORAGE_KEY } from './books'
import type { Book, Library, SavedBook, Shelf } from './books'
import { discoverBooks, getCatalogSource, getDescription, searchBookPage } from './api'
import { catalogGenres, catalogLocales, CATALOG_LOCALE_KEY, isCatalogLocale, parseBookSearch } from './catalog'
import type { CatalogGenre, CatalogLocale } from './catalog'

type View = 'discover' | 'library' | Shelf
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

function SelectMenu<T extends string>({ label, value, options, onChange, placeholder, className = '' }: {
  label: string; value?: T; options: readonly { value: T; label: string }[]
  onChange: (value: T) => void; placeholder?: string; className?: string
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return <Select.Root open={open} onOpenChange={setOpen} value={value} onValueChange={value => {
    const option = options.find(item => item.value === value)
    if (option) onChange(option.value)
  }}>
    <Select.Trigger ref={trigger} className={`select-trigger ${className}`} aria-label={label}>
      <Select.Value placeholder={placeholder} /><Select.Icon><ChevronDown size={15} /></Select.Icon>
    </Select.Trigger>
    <Select.Portal container={trigger.current?.closest('dialog') ?? document.body}>
      <Select.Content className="select-menu" position="popper" sideOffset={6} collisionPadding={12}>
        <Select.ScrollUpButton className="select-scroll">▲</Select.ScrollUpButton>
        <Select.Viewport className="select-options">
          {options.map(option => <Select.Item key={option.value} value={option.value} className="select-option">
            <Select.ItemText>{option.label}</Select.ItemText><Select.ItemIndicator><Check size={15} /></Select.ItemIndicator>
          </Select.Item>)}
        </Select.Viewport>
        <Select.ScrollDownButton className="select-scroll">▼</Select.ScrollDownButton>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
}

function Cover({ book, className = '' }: { book: Book; className?: string }) {
  const [failed, setFailed] = useState(false)
  return <div className={`book-cover ${className}`} style={{ backgroundColor: book.color }}>
    <div className="cover-fallback"><BookOpen size={26} /><span>{book.title}</span><small>{book.author}</small></div>
    {book.cover && !failed && <img src={book.cover} alt={`Copertina di ${book.title}`} loading="lazy"
      onError={() => setFailed(true)} onLoad={event => {
        if (event.currentTarget.naturalWidth < 10) setFailed(true)
      }} />}
  </div>
}

function HeroArt() {
  return <div className="hero-art" aria-hidden="true">
    <div className="art-orbit" /><div className="art-orbit second" />
    <span className="art-star star-one">✦</span><span className="art-star star-two">✧</span>
    <span className="art-dot" />
    <div className="art-book art-book-back"><span>STORIE<br />DA ABITARE</span><Flower2 /></div>
    <div className="art-book art-book-front"><small>IL MONDO,</small><span>una pagina<br /><i>alla volta.</i></span><div className="art-sun" /><div className="art-hill" /><BookOpen size={17} /></div>
    <div className="art-book-flat" /><div className="art-leaf leaf-one" /><div className="art-leaf leaf-two" />
    <div className="art-label"><Heart size={13} /> La felicità sa di carta</div>
  </div>
}

function BookCard({ book, saved, showIsbn, onOpen, onSave }: {
  book: Book; saved?: SavedBook; showIsbn: boolean; onOpen: () => void; onSave: () => void
}) {
  return <article className="book-card">
    <div className="cover-stage">
      <button className="cover-open" onClick={onOpen} aria-label={`Apri ${book.title}`}><Cover book={book} /></button>
      <button className={`save-book ${saved ? 'is-saved' : ''}`} onClick={onSave}
        aria-label={saved ? `${book.title}: ${shelfLabels[saved.shelf]}, apri scheda` : `Aggiungi ${book.title} a Da leggere`}
        title={saved ? shelfLabels[saved.shelf] : 'Voglio leggerlo'}>
        {saved ? <Check size={17} /> : <Plus size={18} />}
      </button>
      {saved && <span className="shelf-badge">{shelfLabels[saved.shelf]}</span>}
    </div>
    <span className="book-genre">{book.genre}</span>
    <button className="book-title" onClick={onOpen}>{book.title}</button>
    <p className="book-author">{book.author}</p>
    {book.isbn && (book.publisher || showIsbn) && <p className="book-edition">{book.publisher && <span>{book.publisher}</span>}{showIsbn && <>ISBN {book.isbn}</>}</p>}
    {saved?.shelf === 'reading' && <div className="card-progress"><div><span style={{ width: `${saved.progress}%` }} /></div><small>{saved.progress}%</small></div>}
    {saved?.shelf === 'read' && saved.rating > 0 && <div className="card-stars" aria-label={`${saved.rating} stelle su 5`}>{Array.from({ length: saved.rating }, (_, i) => <Star key={i} size={12} fill="currentColor" />)}</div>}
  </article>
}

function BookDetails({ book, saved, onClose, onShelf, onUpdate, onRemove }: {
  book: Book; saved?: SavedBook; onClose: () => void
  onShelf: (book: Book, shelf: Shelf) => void
  onUpdate: (book: Book, patch: Partial<Pick<SavedBook, 'progress' | 'rating'>>) => void
  onRemove: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [detail, setDetail] = useState(book)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useLayoutEffect(() => {
    const element = dialog.current
    const scrollY = window.scrollY
    const scrollX = window.scrollX
    const body = document.body
    const root = document.documentElement
    const properties = ['position', 'top', 'left', 'right', 'width', 'overflow'] as const
    const previous = properties.map(property => ({ property, value: body.style.getPropertyValue(property), priority: body.style.getPropertyPriority(property) }))
    const rootOverflow = root.style.getPropertyValue('overflow')
    const rootPriority = root.style.getPropertyPriority('overflow')
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = '0'
    body.style.right = '0'
    body.style.width = '100%'
    body.style.overflow = 'hidden'
    root.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      previous.forEach(({ property, value, priority }) => {
        if (value) body.style.setProperty(property, value, priority)
        else body.style.removeProperty(property)
      })
      if (rootOverflow) root.style.setProperty('overflow', rootOverflow, rootPriority)
      else root.style.removeProperty('overflow')
      window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' })
    }
  }, [])
  useEffect(() => {
    if (book.description || (!/^\/(?:works|books)\//.test(book.id) && !book.id.startsWith('google:'))) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    getDescription(book.id, controller.signal, book.workId).then(description => {
      if (!controller.signal.aborted) setDetail({ ...book, description })
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof TypeError
        ? 'Connessione non riuscita. Controlla la rete e riprova.'
        : err instanceof Error ? err.message : 'Errore nel caricamento della trama.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [book, retry])
  return <dialog ref={dialog} className="book-dialog" onCancel={onClose} onClick={event => {
    if (event.target === event.currentTarget) onClose()
  }} aria-labelledby="detail-title">
    <button className="icon-button dialog-close" onClick={onClose} aria-label="Chiudi scheda"><X size={21} /></button>
    <div className="detail-top">
      <div className="detail-cover-wrap"><Cover book={detail} /></div>
      <div className="detail-heading"><span className="eyebrow">{detail.genre}</span><h2 id="detail-title">{detail.title}</h2><p>{detail.author}</p>
        <div className="detail-meta">{detail.year && <span>{detail.year}</span>}{detail.pages && <span>{detail.pages} pagine</span>}</div>
        {detail.publisher && <p className="detail-publisher">{detail.publisher}</p>}
        {detail.isbn && <p className="detail-isbn">ISBN {detail.isbn}{detail.language && <span> · {detail.language.toUpperCase()}</span>}</p>}
        <span className="shelf-select-label">{saved ? 'Nella tua libreria' : 'Fai spazio a una nuova storia'}</span>
        <div className="select-wrap"><BookMarked size={17} /><SelectMenu<Shelf>
          label={saved ? 'Nella tua libreria' : 'Fai spazio a una nuova storia'}
          value={saved?.shelf} placeholder="Aggiungi alla libreria"
          options={(['want', 'reading', 'read'] as const).map(value => ({ value, label: shelfLabels[value] }))}
          onChange={value => onShelf(detail, value)} className="shelf-trigger" /></div>
      </div>
    </div>
    <div className="detail-body">
      <div className="section-title-row"><h3>Dentro la storia</h3><BookOpen size={19} /></div>
      {loading ? <p className="loading-inline" role="status"><LoaderCircle size={17} className="spin" /> Cerco la trama…</p>
        : error ? <div className="inline-error" role="alert">{error} <button onClick={() => setRetry(value => value + 1)}>Riprova</button></div>
          : <p className="synopsis">{detail.description ?? 'La trama non è disponibile per questo libro nel catalogo. Puoi comunque aggiungerlo alla tua libreria.'}</p>}
      <p className="source-note">{detail.id.startsWith('seed-') ? 'Sintesi originale della redazione · Le copertine possono riferirsi a edizioni diverse.'
        : detail.id.startsWith('google:') ? <><a href={`https://books.google.com/books?id=${encodeURIComponent(detail.id.slice(7))}`} target="_blank" rel="noopener noreferrer">Fonte: Google Books <ExternalLink size={10} /></a> · La trama può essere nella lingua originale.</>
          : 'Fonte: Open Library · La trama può essere nella lingua originale.'}</p>
      {saved?.shelf === 'reading' && <div className="reading-progress">
        <label htmlFor="progress">Il tuo viaggio tra le pagine <strong>{saved.progress}%</strong></label>
        <input id="progress" type="range" min="0" max="100" step="1" value={saved.progress}
          onChange={event => onUpdate(detail, { progress: Number(event.target.value) })} />
        <div className="progress-caption"><span>Appena iniziato</span><button onClick={() => onShelf(detail, 'read')}>L’ho finito <Check size={14} /></button></div>
      </div>}
      {saved?.shelf === 'read' && <div className="rating"><span>Quanto ti è piaciuto?</span><div role="group" aria-label="Valutazione del libro">
        {[1, 2, 3, 4, 5].map(value => <button key={value} aria-label={`${value} ${value === 1 ? 'stella' : 'stelle'}`} aria-pressed={saved.rating === value}
          onClick={() => onUpdate(detail, { rating: saved.rating === value ? 0 : value })}>
          <Star fill={value <= saved.rating ? 'currentColor' : 'none'} size={25} /></button>)}
      </div></div>}
      {saved && <button className="remove-book" onClick={onRemove}><Trash2 size={14} /> Rimuovi dalla libreria</button>}
    </div>
  </dialog>
}

export default function App() {
  const searchSource = getCatalogSource()
  const [catalogSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(CATALOG_LOCALE_KEY)
      if (saved !== null && !isCatalogLocale(saved)) {
        return { locale: 'it-IT' as CatalogLocale, error: 'Preferenza lingua/paese non valida. Seleziona nuovamente il catalogo desiderato.' }
      }
      return { locale: saved ?? 'it-IT', error: '' }
    } catch {
      return { locale: 'it-IT' as CatalogLocale, error: 'Non riesco a leggere la preferenza lingua/paese. Controlla le impostazioni del browser.' }
    }
  })
  const [catalogLocale, setCatalogLocale] = useState<CatalogLocale>(catalogSettings.locale)
  const [initial] = useState(() => {
    try { return { library: parseLibrary(localStorage.getItem(STORAGE_KEY)), error: '' } }
    catch { return { library: {} as Library, error: 'Non riesco a leggere la libreria salvata. I dati esistenti non verranno sovrascritti. Verifica le impostazioni del browser o ripristina una copia esportata.' } }
  })
  const [library, setLibrary] = useState<Library>(initial.library)
  const libraryRef = useRef(library)
  const [storageError, setStorageError] = useState(initial.error)
  const [view, setView] = useState<View>('discover')
  const [genre, setGenre] = useState<CatalogGenre>('Tutti')
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [results, setResults] = useState<Book[]>([])
  const [searchState, setSearchState] = useState<'loading' | 'done' | 'error'>('loading')
  const [offset, setOffset] = useState(0)
  const [nextOffset, setNextOffset] = useState<number>()
  const [searchError, setSearchError] = useState('')
  const [searchAttempt, setSearchAttempt] = useState(0)
  const [selected, setSelected] = useState<Book | null>(null)
  const [notice, setNotice] = useState(catalogSettings.error)
  const [online, setOnline] = useState(navigator.onLine)
  const [install, setInstall] = useState<InstallEvent | null>(null)
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  const [sort, setSort] = useState('suggested')
  const importInput = useRef<HTMLInputElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const searchSection = useRef<HTMLElement>(null)

  const commit = useCallback((next: Library) => {
    if (initial.error) { setNotice('Salvataggio bloccato per proteggere i dati esistenti. Usa “Importa” per ripristinare una copia valida.'); return }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      libraryRef.current = next
      setLibrary(next)
      setStorageError('')
    } catch { setStorageError('Spazio insufficiente o salvataggio bloccato. La modifica non è stata salvata: esporta la libreria e controlla le impostazioni del browser.') }
  }, [initial.error])

  const saveShelf = (book: Book, shelf: Shelf) => {
    commit(setBookShelf(libraryRef.current, book, shelf))
  }
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4500)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    const onInstall = (event: Event) => { event.preventDefault(); setInstall(event as InstallEvent) }
    const onInstalled = () => { setInstall(null); setShowInstallHelp(false); setNotice('App installata. Buone letture!') }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('beforeinstallprompt', onInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('beforeinstallprompt', onInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])
  useEffect(() => {
    if (view !== 'discover') return
    const controller = new AbortController()
    setSearchState('loading')
    setSearchError('')
    const request = submitted
      ? searchBookPage(submitted, controller.signal, catalogLocale, offset)
      : discoverBooks(controller.signal, catalogLocale, genre, offset)
    request.then(items => {
      if (!controller.signal.aborted) {
        setResults(previous => mergeCatalogBooks(offset === 0 ? [] : previous, items.books))
        setNextOffset(items.nextOffset)
        setSearchState('done')
      }
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) {
        setSearchState('error')
        setSearchError(err instanceof TypeError
          ? 'Connessione non riuscita. Controlla la rete e riprova.'
          : err instanceof Error ? err.message : 'Connessione non riuscita. Controlla la rete e riprova.')
      }
    })
    return () => controller.abort()
  }, [view, submitted, genre, searchAttempt, catalogLocale, offset])

  const resetCatalog = () => {
    setOffset(0); setNextOffset(undefined); setResults([]); setSearchState('loading'); setSearchError('')
  }
  const navigate = (next: View) => {
    resetCatalog()
    if (next === 'discover') setSearchAttempt(value => value + 1)
    setView(next); setQuery(''); setSubmitted(''); setGenre('Tutti'); setSort('suggested')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const submitSearch = () => {
    const value = query.trim()
    if (!value || view !== 'discover') return
    resetCatalog()
    setView('discover'); setGenre('Tutti'); setSort('suggested'); setSubmitted(value); setSearchAttempt(value => value + 1)
  }
  const counts = Object.values(library).reduce((totals, item) => {
    totals[item.shelf]++
    return totals
  }, { reading: 0, want: 0, read: 0 })
  const discovering = view === 'discover'
  const searching = discovering && !!submitted
  const catalogSource = searching ? searchSource : 'Open Library'
  const submittedSearch = parseBookSearch(submitted)
  const searchedIsbn = submittedSearch.kind === 'isbn' ? submittedSearch.isbn : undefined
  const invalidIsbn = submittedSearch.kind === 'invalid-isbn'
  const source = discovering ? results : Object.values(library)
    .filter(item => view === 'library' || item.shelf === view).map(item => item.book)
  const filtered = filterBooks(source, discovering ? '' : query, discovering ? 'Tutti' : genre)
  const displayed = sort === 'title' ? [...filtered].sort((a, b) => a.title.localeCompare(b.title, catalogLocales[catalogLocale].language))
    : sort === 'author' ? [...filtered].sort((a, b) => a.author.localeCompare(b.author, catalogLocales[catalogLocale].language)) : filtered
  const title = searching ? searchedIsbn ? `Risultati per ISBN ${searchedIsbn}` : `Risultati per “${submitted}”` : discovering ? 'Esplora il catalogo' : view === 'library' ? 'La mia libreria' : shelfLabels[view]
  const openBook = (book: Book) => setSelected(libraryRef.current[book.id]?.book ?? book)

  function exportLibrary() {
    const blob = new Blob([JSON.stringify(libraryRef.current, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = 'tra-le-righe-libreria.json'; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function importLibrary(file?: File) {
    if (!file) return
    try {
      const imported = parseLibrary(await file.text())
      const next = { ...libraryRef.current, ...imported }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      libraryRef.current = next; setLibrary(next); setStorageError('')
      setNotice('Libreria importata. I libri già presenti sono stati uniti.')
      if (initial.error) window.location.reload()
    } catch (error: unknown) {
      setNotice(`Importazione non riuscita: ${error instanceof Error ? error.message : 'file non valido'}. I dati non sono stati modificati.`)
    }
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main">Vai al contenuto</a>
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('discover')} aria-label="Tra le righe, pagina iniziale"><span className="brand-icon"><BookOpen size={25} strokeWidth={1.6} /></span><span>tra le righe<span className="brand-dot">.</span><small>IL TUO MONDO DI LIBRI</small></span></button>
      <div className="sidebar-content">
        <span className="nav-label">IL TUO SPAZIO</span>
        <nav className="primary-nav" aria-label="Navigazione principale">
          <button className={discovering ? 'active' : ''} onClick={() => navigate('discover')}><Compass size={20} /> Esplora <span className="active-dot" /></button>
          <button className={view === 'library' ? 'active' : ''} onClick={() => navigate('library')}><LibraryBig size={20} /> La mia libreria <span className="nav-count">{Object.keys(library).length}</span></button>
        </nav>
        <span className="nav-label shelf-label">I MIEI SCAFFALI</span>
        <nav className="shelf-nav" aria-label="Scaffali">
          <button className={view === 'reading' ? 'active' : ''} onClick={() => navigate('reading')}><span className="shelf-dot peach" /> In lettura <span>{counts.reading}</span></button>
          <button className={view === 'want' ? 'active' : ''} onClick={() => navigate('want')}><span className="shelf-dot sage" /> Da leggere <span>{counts.want}</span></button>
          <button className={view === 'read' ? 'active' : ''} onClick={() => navigate('read')}><span className="shelf-dot lavender" /> Letti <span>{counts.read}</span></button>
        </nav>
        <div className="sidebar-invitation"><div className="invitation-icon"><BookHeart size={24} strokeWidth={1.4} /><Sparkles size={14} /></div><h3>Un piccolo spazio.<br />Infinite storie.</h3><p>I libri che ami, quelli che sogni.<br />Tutti qui, insieme a te.</p><button onClick={() => navigate('library')}>Crea il tuo scaffale <ArrowRight size={15} /></button></div>
        <div className="sidebar-bottom"><span className="local-dot" /><span>La tua libreria, solo tua.<small>Salvata su questo dispositivo</small></span><Heart size={15} /></div>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <div className="mobile-brand"><BookOpen size={23} /><span>tra le righe.</span></div>
        <div className="breadcrumb">Il piacere di perdersi in una storia<span>✦</span></div>
        <button className="install-button" onClick={async () => {
          if (install) {
            try { await install.prompt(); await install.userChoice; setInstall(null) }
            catch { setNotice('Installazione non riuscita. Puoi riprovare dal menu del browser.') }
          } else setShowInstallHelp(value => !value)
        }}><ArrowDownToLine size={17} /><span>Portami con te</span></button>
      </header>
      {searchSource === 'Open Library' && <details className="catalog-setup">
        <summary><span>Catalogo limitato · Open Library</span><strong>Attiva Google Books</strong></summary>
        <p>Per alcuni titoli mancano molte edizioni. Configurando una chiave API, Google Books diventa la fonte per le ricerche di titoli, autori e ISBN; al momento non è attivo. Esplora continua a sfogliare Open Library.</p>
        <ol>
          <li>In <a href="https://console.cloud.google.com/apis/library/books.googleapis.com" target="_blank" rel="noopener noreferrer">Google Cloud</a> crea o seleziona un progetto e abilita la Books API.</li>
          <li>Apri <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">Credenziali</a>, crea una chiave API e limitala alla Books API e ai siti web autorizzati.</li>
          <li>Inserisci la chiave nel file locale <code>.env.local</code>: <code>VITE_GOOGLE_BOOKS_API_KEY=la_tua_chiave</code>. Non incollarla in chat.</li>
          <li>Per questa anteprima autorizza <code>http://127.0.0.1:4173/*</code>, poi esegui <code>npm run build</code> e ricarica l’app. Se usi <code>npm run dev</code>, autorizza la porta 5173 e riavvia il server.</li>
        </ol>
        <p>La chiave sarà visibile al browser: le restrizioni su API e siti web sono indispensabili. Guida completa nel README del progetto.</p>
      </details>}
      {showInstallHelp && <div className="install-help" role="status"><BookMarked size={20} /><div><strong>Le tue storie, sempre a portata di mano.</strong><p>Su iPhone: Safari → Condividi → Aggiungi alla schermata Home. Su Android o desktop: menu del browser → Installa app. L’installazione richiede HTTPS o localhost.</p></div><button className="icon-button" aria-label="Chiudi istruzioni" onClick={() => setShowInstallHelp(false)}><X size={18} /></button></div>}
      {!online && <div className="offline-banner" role="status"><WifiOff size={17} /> Sei offline. La tua libreria è qui; per cercare nuovi libri serve una connessione.</div>}
      {storageError && <div className="storage-error" role="alert">{storageError}<button onClick={exportLibrary}>Esporta dati disponibili</button><button onClick={() => importInput.current?.click()}>Importa copia</button></div>}
      <main id="main">
        {!searching && discovering && <>
          <section className="welcome"><div><span className="eyebrow">PER CHI HA SEMPRE UN LIBRO IN TESTA</span><h1>C’è un mondo, <i>tra le righe.</i></h1><p>Ritrova le tue storie preferite. Innamorati della prossima.</p></div></section>
          <section className="hero">
            <div className="hero-copy"><span className="hero-eyebrow"><span /> UNA PAGINA, MILLE POSSIBILITÀ</span><h2>Il prossimo viaggio<br />inizia da un <i>libro.</i></h2><p>Ci sono storie che arrivano al momento giusto.<br />La tua potrebbe essere proprio qui.</p><button className="button-cream" onClick={() => searchSection.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Trova la tua prossima lettura <ArrowRight size={17} /></button><div className="hero-footnote"><span className="tiny-books"><BookOpen size={16} /><Heart size={12} /></span> Per menti curiose e lettori instancabili</div></div><HeroArt />
          </section>
          {counts.reading > 0 && <section className="continue-reading"><div><BookOpen size={20} /><span>Una storia ti aspetta<strong>{Object.values(library).find(item => item.shelf === 'reading')?.book.title}</strong></span></div><button onClick={() => navigate('reading')}>Continua a leggere <ArrowRight size={16} /></button></section>}
        </>}
        {!discovering && <section className="library-intro"><span className="eyebrow">IL TUO DIARIO DI LETTURA</span><h1>Le <i>tue</i> storie.</h1><p>Ogni libro è un incontro. Qui custodisci i tuoi.</p><div className="library-stats"><span><BookOpen size={18} /><strong>{counts.reading}</strong> in lettura</span><span><Bookmark size={18} /><strong>{counts.want}</strong> da leggere</span><span><BookCheck size={18} /><strong>{counts.read}</strong> letti</span></div></section>}
        <section className="catalog-section" ref={searchSection} aria-labelledby="catalog-title">
          <div className="catalog-heading"><div><span className="eyebrow">{discovering ? `DAL CATALOGO ${catalogSource.toUpperCase()}` : 'LA TUA COLLEZIONE'}</span><h2 id="catalog-title">{title}<span className="title-dot">.</span></h2></div>
            <div className="catalog-tools">{!discovering && <><button className="text-button" onClick={exportLibrary} title="Esporta la libreria in JSON" aria-label="Esporta libreria"><ArrowDownToLine size={16} /><span>Esporta</span></button><button className="text-button" onClick={() => importInput.current?.click()} aria-label="Importa libreria"><Plus size={16} /><span>Importa</span></button></>}
              <SelectMenu label="Ordina libri" value={sort} onChange={setSort} className="sort-trigger" options={[
                { value: 'suggested', label: discovering ? 'In evidenza' : 'Ordine di aggiunta' },
                { value: 'title', label: 'Titolo A–Z' }, { value: 'author', label: 'Autore A–Z' },
              ]} />
            </div>
          </div>
          <div className="catalog-controls">
            <form className="search-form" role="search" onSubmit={event => { event.preventDefault(); submitSearch() }}>
              <button type="submit" className="search-submit" aria-label={discovering ? 'Cerca nel catalogo' : 'Cerca nella libreria'}><Search size={19} /></button>
              <input ref={searchInput} aria-label="Cerca per titolo, autore o ISBN" placeholder={discovering ? 'Titolo, autore o ISBN…' : 'Cerca nella tua libreria…'} enterKeyHint="search" value={query} onChange={event => {
                setQuery(event.target.value)
                if (!event.target.value.trim() && submitted) { resetCatalog(); setSubmitted(''); setGenre('Tutti') }
              }} />
              {query && <button type="button" className="clear-search" onClick={() => { if (submitted) resetCatalog(); setQuery(''); setSubmitted(''); searchInput.current?.focus() }} aria-label="Cancella ricerca"><X size={15} /></button>}
              {discovering && <kbd>Invio ↵</kbd>}
            </form>
            {discovering && <div className="catalog-preferences"><span className="catalog-preferences-label"><Globe2 size={16} /> Lingua e paese dei libri</span><SelectMenu label="Lingua e paese dei libri" value={catalogLocale} className="locale-trigger" options={Object.entries(catalogLocales).map(([value, market]) => {
              if (!isCatalogLocale(value)) throw new Error('Lingua e paese non supportati.')
              return { value, label: market.label }
            })} onChange={next => {
            if (!isCatalogLocale(next)) { setNotice('Lingua e paese non supportati.'); return }
            if (next === catalogLocale) return
            try {
              localStorage.setItem(CATALOG_LOCALE_KEY, next)
              setCatalogLocale(next)
              resetCatalog()
            } catch { setNotice('Non è stato possibile salvare lingua e paese. La preferenza non è stata modificata.') }
            }} /></div>}
          </div>
          {!discovering ? <div className="filter-row library-filters" aria-label="Filtra scaffali">{(['library', 'reading', 'want', 'read'] as const).map(shelf => <button key={shelf} className={view === shelf ? 'selected' : ''} onClick={() => { setView(shelf); setGenre('Tutti') }}>{shelf === 'library' ? 'Tutti i libri' : shelfLabels[shelf]}<span>{shelf === 'library' ? Object.keys(library).length : counts[shelf]}</span></button>)}</div>
            : !searching && <div className="filter-row" aria-label="Generi letterari">{catalogGenres.map(item => <button className={genre === item ? 'selected' : ''} aria-pressed={genre === item} key={item} onClick={() => {
              if (genre !== item) { resetCatalog(); setGenre(item) }
            }}>{item === 'Tutti' && <Sparkles size={14} />}{item}</button>)}</div>}
          {searching && <button className="back-link" onClick={() => { resetCatalog(); setSubmitted(''); setQuery(''); setGenre('Tutti') }}><ArrowLeft size={15} /> Torna a Esplora</button>}
          {searching && <p className="edition-search-note">{searchedIsbn
            ? 'Ricerca dell’edizione esatta per ISBN, senza filtro lingua.'
            : <>Edizioni con ISBN · {catalogLocales[catalogLocale].label} · {catalogSource === 'Google Books' ? 'Risultati per pertinenza; le edizioni segnalate come eBook sono escluse.' : 'Open Library: copertura limitata, un’edizione per opera.'} Il paese selezionato non garantisce la distribuzione locale.</>}</p>}
          {query.trim() && !searching && <div className="local-search-note">{discovering ? <>Premi Invio per cercare “{query}” in tutto il catalogo online. <button onClick={submitSearch}>Cerca nel catalogo online <ArrowRight size={14} /></button></> : `Filtro nella libreria per “${query}”.`}</div>}
          {discovering && offset === 0 && searchState === 'loading' ? <div className="empty-state" role="status"><LoaderCircle className="spin" size={30} /><h3>Tra migliaia di storie…</h3><p>Sto cercando il tuo prossimo libro.</p></div>
            : discovering && offset === 0 && searchState === 'error' ? <div className="empty-state" role="alert">{invalidIsbn ? <BookMarked size={30} /> : <WifiOff size={30} />}<h3>{invalidIsbn ? 'Controlla il codice ISBN' : 'Il catalogo si fa attendere'}</h3><p>{searchError}</p><button className="button-green" onClick={() => {
              if (invalidIsbn) { searchInput.current?.focus(); searchInput.current?.select() }
              else setSearchAttempt(value => value + 1)
            }}>{invalidIsbn ? 'Correggi ISBN' : 'Riprova'}</button></div>
              : displayed.length ? <div className="book-grid">{displayed.map(book => <BookCard key={book.id} book={book} saved={library[book.id]} showIsbn={!discovering || searching} onOpen={() => openBook(book)} onSave={() => {
                if (libraryRef.current[book.id]) openBook(book)
                else saveShelf(book, 'want')
              }} />)}</div> : <div className="empty-state"><BookHeart size={38} strokeWidth={1.2} /><h3>{discovering ? 'Nessun libro in questa pagina' : query ? 'Questa storia non è ancora qui' : 'Uno scaffale pieno di possibilità'}</h3><p>{discovering ? searchedIsbn ? 'Nessuna edizione corrispondente a questo ISBN è stata trovata nel catalogo. Controlla il codice: non verranno mostrate edizioni diverse.' : nextOffset !== undefined ? 'Questa pagina non contiene edizioni valide nella lingua scelta. Carica altri risultati per proseguire.' : 'Nessuna edizione con ISBN nella lingua scelta è stata trovata nel catalogo. Prova un altro genere, un titolo, un autore o cambia lingua.' : query ? 'Prova un altro titolo, il nome di un autore o un ISBN.' : 'Ogni libreria inizia da un primo libro. Tocca + su una copertina per aggiungerlo.'}</p><button className="button-green" onClick={() => {
                if (discovering) { resetCatalog(); setQuery(''); setSubmitted(''); setGenre('Tutti'); searchInput.current?.focus(); setSearchAttempt(value => value + 1) }
                else if (query.trim()) { setQuery(''); searchInput.current?.focus() }
                else navigate('discover')
              }}>{!discovering && query.trim() ? 'Cancella filtro' : query || searching ? 'Esplora altri libri' : 'Trova la tua prima storia'}<ArrowRight size={16} /></button></div>}
          {discovering && offset > 0 && searchState === 'error' && <div className="inline-error catalog-page-error" role="alert">{searchError} I libri già caricati restano disponibili. <button onClick={() => setSearchAttempt(value => value + 1)}>Riprova</button></div>}
          {discovering && nextOffset !== undefined && <div className="catalog-bottom catalog-pagination"><span>{displayed.length} {displayed.length === 1 ? 'edizione caricata' : 'edizioni caricate'}</span><button className="button-green" disabled={searchState === 'loading'} onClick={() => {
            if (nextOffset !== undefined) {
              if (nextOffset === offset) setSearchAttempt(value => value + 1)
              setOffset(nextOffset); setSearchState('loading'); setSearchError('')
            }
          }}>{searchState === 'loading' ? <><LoaderCircle className="spin" size={16} /> Caricamento…</> : <>Carica altri libri <Plus size={16} /></>}</button></div>}
          {discovering && searchState === 'done' && displayed.length > 0 && <p className="results-note">{displayed.length} {displayed.length === 1 ? 'edizione' : 'edizioni'} · Catalogo {catalogSource} · {searchedIsbn ? 'Corrispondenza ISBN-10 / ISBN-13, senza filtro lingua.' : `${catalogLocales[catalogLocale].label} · Nessun ripiego automatico su altre lingue.`} {nextOffset === undefined && !searchedIsbn && 'Fine dei risultati per questa selezione. Prova un altro genere o una ricerca.'} Le trame possono essere nella lingua originale.</p>}
        </section>
        {discovering && !searching && <section className="editorial-strip"><div className="editorial-icon"><Flower2 size={34} strokeWidth={1.2} /></div><div><span className="eyebrow">IL BELLO DELLA LETTURA</span><h3>Non serve andare lontano, <i>basta aprire un libro.</i></h3></div><BookOpen size={30} strokeWidth={1.2} /></section>}
        <footer><span>tra le righe<span className="brand-dot">.</span><small>Un posto per le storie. E per te.</small></span><p>Fatto per chi ama leggere <Heart size={12} /></p></footer>
      </main>
    </div>
    <nav className="mobile-nav" aria-label="Navigazione mobile"><button className={discovering ? 'active' : ''} onClick={() => navigate('discover')}><Compass size={21} />Esplora</button><button className={view === 'library' ? 'active' : ''} onClick={() => navigate('library')}><LibraryBig size={21} />Libreria</button><button className={view === 'reading' ? 'active' : ''} onClick={() => navigate('reading')}><BookOpen size={21} />In lettura</button><button className={view === 'want' ? 'active' : ''} onClick={() => navigate('want')}><Bookmark size={21} />Da leggere</button><button className={view === 'read' ? 'active' : ''} onClick={() => navigate('read')}><BookCheck size={21} />Letti</button></nav>
    <input ref={importInput} type="file" accept=".json,application/json" hidden aria-label="Importa libreria" onChange={event => { void importLibrary(event.target.files?.[0]); event.target.value = '' }} />
    {selected && <BookDetails key={selected.id} book={selected} saved={library[selected.id]} onClose={() => setSelected(null)} onShelf={saveShelf}
      onUpdate={(book, patch) => {
        const current = libraryRef.current[book.id]
        if (current) commit({ ...libraryRef.current, [book.id]: { ...current, book, ...patch } })
      }} onRemove={() => {
        const next = { ...libraryRef.current }; delete next[selected.id]; commit(next); setSelected(null)
      }} />}
    {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Chiudi notifica"><X size={16} /></button></div>}
  </div>
}
