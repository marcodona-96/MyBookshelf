import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { X } from 'lucide-react'
import BookDialog from './BookDialog'
import { isManualCover, manualCoverTypes, MAX_MANUAL_COVER_BYTES, shelfLabels } from './books'
import type { Book, Shelf } from './books'
import { catalogGenres, normalizeIsbn } from './catalog'

function readCover(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (isManualCover(reader.result)) resolve(reader.result)
      else reject(new Error('Formato della copertina non valido.'))
    }
    reader.onerror = () => reject(new Error('Non è stato possibile leggere la copertina.'))
    reader.readAsDataURL(file)
  })
}

export default function ManualBookDialog({ book, onClose, onSave }: {
  book?: Book; onClose: () => void; onSave: (book: Book, shelf: Shelf) => string | undefined
}) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const coverInput = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    const title = text('title')
    const author = text('author')
    const isbnInput = text('isbn')
    const isbn = normalizeIsbn(isbnInput)
    const year = text('year') ? Number(text('year')) : undefined
    const pages = text('pages') ? Number(text('pages')) : undefined
    const shelf = data.get('shelf') ?? 'want'
    if (!title || !author) { setError('Inserisci il titolo e l’autore.'); return }
    if (isbnInput && !isbn) { setError('Inserisci un ISBN-10 o ISBN-13 valido, oppure lascia il campo vuoto.'); return }
    if ([year, pages].some(value => value !== undefined && (!Number.isSafeInteger(value) || value < 1))) {
      setError('L’anno e il numero di pagine devono essere interi positivi.')
      return
    }
    if (shelf !== 'reading' && shelf !== 'want' && shelf !== 'read') { setError('Seleziona uno scaffale valido.'); return }

    let cover = data.has('remove-cover') ? undefined : book?.cover
    const file = coverInput.current?.files?.[0]
    if (file) {
      if (!manualCoverTypes.some(type => type === file.type) || !file.size || file.size > MAX_MANUAL_COVER_BYTES) {
        setError('Seleziona un’immagine JPEG, PNG o WebP non vuota, di massimo 1 MB.')
        return
      }
      setSaving(true)
      setError('')
      try { cover = await readCover(file) }
      catch (error: unknown) {
        setError(error instanceof Error ? error.message : 'Non è stato possibile caricare la copertina.')
        setSaving(false)
        return
      }
    }

    const saveError = onSave({
      id: book?.id ?? `manual:${crypto.randomUUID()}`, title, author, isbn, year, pages, cover,
      genre: text('genre'), publisher: text('publisher') || undefined,
      language: text('language') || undefined, description: text('description') || undefined,
      color: book?.color ?? '#b7bda9',
    }, shelf)
    if (saveError) {
      setError(saveError)
      setSaving(false)
    }
  }

  return <BookDialog titleId="manual-book-title" onClose={() => { if (!saving) onClose() }}>
    <button className="icon-button dialog-close" onClick={onClose} disabled={saving} aria-label="Chiudi modulo"><X size={21} /></button>
    <div className="detail-body">
      <div className="section-title-row"><h3 id="manual-book-title">{book ? 'Modifica libro' : 'Aggiungi libro manualmente'}</h3></div>
      <p className="manual-book-note">Titolo e autore sono obbligatori. Gli altri campi, incluso l’ISBN, sono facoltativi.</p>
      <form className="manual-book-form" onSubmit={event => { void submit(event) }}>
        <div className="manual-book-fields">
          <label>Titolo<input name="title" defaultValue={book?.title} required /></label>
          <label>Autore<input name="author" defaultValue={book?.author} required /></label>
          <label>ISBN<input name="isbn" defaultValue={book?.isbn} /></label>
          <label>Genere<select name="genre" defaultValue={book?.genre === 'Dal catalogo' ? '' : book?.genre ?? ''}>
            <option value="">Nessun genere</option>
            {book?.genre && book.genre !== 'Dal catalogo' && !catalogGenres.some(genre => genre === book.genre) && <option>{book.genre}</option>}
            {catalogGenres.filter(genre => genre !== 'Tutti').map(genre => <option key={genre}>{genre}</option>)}
          </select></label>
          <label>Editore<input name="publisher" defaultValue={book?.publisher} /></label>
          <label>Lingua<input name="language" defaultValue={book?.language} /></label>
          <label>Anno di pubblicazione<input type="number" name="year" min={1} step={1} defaultValue={book?.year} /></label>
          <label>Numero di pagine<input type="number" name="pages" min={1} step={1} defaultValue={book?.pages} /></label>
        </div>
        <label>Trama<textarea name="description" rows={3} defaultValue={book?.description} /></label>
        <label>Copertina<input ref={coverInput} type="file" accept={manualCoverTypes.join(',')} aria-describedby="manual-cover-hint" /></label>
        <p id="manual-cover-hint" className="manual-book-note">JPEG, PNG o WebP, massimo 1 MB. L’immagine resta sul dispositivo.</p>
        {book?.cover && <label className="manual-cover-remove"><input type="checkbox" name="remove-cover" /> Rimuovi la copertina attuale</label>}
        {!book && <label>Scaffale<select name="shelf" defaultValue="want">
          {(['want', 'reading', 'read'] as const).map(shelf => <option key={shelf} value={shelf}>{shelfLabels[shelf]}</option>)}
        </select></label>}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="manual-book-actions">
          <button type="button" className="text-button" onClick={onClose} disabled={saving}>Annulla</button>
          <button type="submit" className="button-green" disabled={saving}>{saving ? 'Caricamento…' : 'Salva libro'}</button>
        </div>
      </form>
    </div>
  </BookDialog>
}
