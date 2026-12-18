import { getReadingStatistics } from './books'
import type { Library } from './books'

const monthFormat = new Intl.DateTimeFormat('it', { month: 'long', timeZone: 'UTC' })
const numberFormat = new Intl.NumberFormat('it', { maximumFractionDigits: 1 })

export default function ReadingStatistics({ library, onOpenRead }: { library: Library; onOpenRead: () => void }) {
  const { completed, monthlyCompletions, pagesPerDay, genres } = getReadingStatistics(library)
  const peak = Math.max(...monthlyCompletions)
  const months = monthlyCompletions.map((count, index) => ({
    count, name: monthFormat.format(Date.UTC(2020, index, 1)),
  }))

  return <section className="library-intro reading-statistics" aria-labelledby="stats-title">
    <span className="eyebrow">IL TUO DIARIO DI LETTURA</span>
    <h1 id="stats-title">Statistiche di <i>lettura</i></h1>
    <div className="stats-grid">
      <section className="stats-panel">
        <h2>Libri letti</h2>
        <p className="stats-number">{completed}</p>
        <button className="text-button" onClick={onOpenRead}>Vai allo scaffale Letti</button>
      </section>
      <section className="stats-panel">
        <h2>Media di pagine al giorno</h2>
        {pagesPerDay === null
          ? <p>Aggiungi entrambe le date a un libro letto con un numero di pagine noto.</p>
          : <p className="stats-number">{numberFormat.format(pagesPerDay)}</p>}
        <p>Stima sui giorni coperti dalle letture concluse con entrambe le date e un numero di pagine noto. I giorni sovrapposti contano una volta sola.</p>
      </section>
      <section className="stats-panel">
        <h2>Libri conclusi per mese</h2>
        {peak === 0 ? <p>Aggiungi la data di fine ai libri letti per vedere in quali mesi ne concludi di più.</p> : <>
          <p>Più libri conclusi: <strong>{months.filter(month => month.count === peak).map(month => month.name).join(', ')}</strong>. Tutti gli anni, per data di fine.</p>
          <ul className="stats-list monthly-completions">{months.map(({ name, count }) => <li key={name}>
            <span>{name}</span><meter aria-label={name} min={0} max={peak} value={count} /><strong>{count}</strong>
          </li>)}</ul>
        </>}
      </section>
      <section className="stats-panel">
        <h2>Generi più letti</h2>
        {genres.length === 0 ? <p>Nessun libro letto con un genere noto.</p> : <ul className="stats-list">
          {genres.map(([genre, count]) => <li key={genre}><span>{genre}</span><strong>{count}</strong></li>)}
        </ul>}
      </section>
    </div>
  </section>
}
