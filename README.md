# MyBookshelf

A responsive personal book library in Italian, installable as a PWA.

## Getting started

Requires Node.js 22.12+ or 24+.

```sh
npm install
npm run dev
```

The terminal shows the local address. For the installable, offline version:

```sh
npm run build
npm run preview
```

In production, publish the contents of `dist` over HTTPS. The service worker
is generated only during the build. After an initial online visit, the interface
and local library are available offline; previously loaded covers are cached.
Searching and loading new descriptions require a network connection.

## Enable Google Books

Google Books becomes the source for title, author, and ISBN searches when an API
key is configured. Explore continues to browse Open Library. Without a key,
searches also use Open Library and explicitly show "Catalogo limitato" (limited
catalog): for some titles, such as *I fratelli Karamazov*, this source does not
catalog many Italian editions available on the market. Correcting the language
filter cannot add data missing from the source.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or
   select a project.
2. In the [API library, Books API](https://console.cloud.google.com/apis/library/books.googleapis.com),
   click **Enable**.
3. Under [APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials),
   select **Create credentials > API key**.
4. Edit the key:
   - Under **Application restrictions**, select **Websites**.
   - Authorize only the addresses you use, for example:
     `http://127.0.0.1:4173/*` for preview,
     `http://127.0.0.1:5173/*` for development,
     and, if using localhost, the corresponding `http://localhost:4173/*` and
     `http://localhost:5173/*`.
   - In production, add your HTTPS domain rather than authorizing all websites.
   - Under **API restrictions**, select **Restrict key > Books API**.
5. Put the key only in the local `.env.local` file provided in the project.
   For a new copy of the project, use `.env.example` as a template.

   ```dotenv
   VITE_GOOGLE_BOOKS_API_KEY=your_api_key
   ```

6. Vite reads the configuration at startup or build time:
   - With `npm run dev`, stop and restart the server.
   - For preview, run `npm run build`, then start `npm run preview` if it is not
     already running, and reload the app when the service worker updates.
   - In production, set the variable before building and redeploy `dist`.
7. Run a search and check that the heading says **DAL CATALOGO GOOGLE BOOKS**
   (from the Google Books catalog), not Open Library.

A key used by a frontend is visible in the browser: it is not a server-side
secret. Website and Books API restrictions are essential. Do not paste the key
into chat, put it in source code, or commit `.env.local` (already excluded by
`.gitignore`). Monitor your quota in Google Cloud; a fixed number of free
requests is not guaranteed.

A 429 error indicates that the quota is exhausted; for 400/401/403 errors, check
the key, API activation, referrer restrictions, and quota. The app shows the
error and does **not** mask it with results from another provider. To
intentionally return to the Open Library catalog, clear the variable and
restart or rebuild the app.

## ISBN search

Use the **Titolo, autore o ISBN** (title, author, or ISBN) field, then press
Enter or the search icon. The field is in the catalog section. In the personal
library and shelves, it only filters saved books, without online searches even
when pressing Enter or the search icon. To search online, open **Esplora**
(Explore).

ISBN-10 and ISBN-13 are accepted with spaces or hyphens and an optional prefix:
`978-88-043-7631-6`, `8804376317`, or `ISBN-13: 9788804376316`.
The check digit is validated before contacting the catalog: an invalid code
shows a message and the **Correggi ISBN** (correct ISBN) button. A short
numeric title, such as `1984`, remains a title search.

Both providers use the specific `isbn:` filter, and the app also verifies the
results: it never falls back to another edition of the same book. Equivalent
ISBN-10 and ISBN-13 codes are recognized as the same edition, even when the
catalog reports only one format. If the first request finds no exact match, the
app also queries the same catalog using the equivalent format (for example,
`9788863113853` and `8863113858`). ISBN-13 codes beginning with `979` have no
ISBN-10 equivalent. Network, quota, and authorization errors are reported
without trying other codes.

For ISBN searches, the language filter is intentionally disabled: the code
already identifies a specific edition. The language reported by the source is
shown when available. Google's exclusions for magazines and records marked as
eBooks still apply. Coverage always depends on the active catalog.

ISBN also works as a filter for books already saved in the local library,
without network requests.

## Features

- Explore loads books from the online catalog in the selected language, not
  from a fixed list. Genres start new online queries; **Carica altri libri**
  (load more books) fetches additional pages, including in title and author
  searches. The Explore grid does not show ISBNs: they remain visible in book
  details, search results, and the personal library. Duplicates across pages
  are excluded by identifier and equivalent ISBN. Changing the language or
  genre starts again from the first page; responses from previous requests are
  ignored. An error on a later page keeps the books already loaded and allows
  the same page to be retried.
- **Explore uses Open Library**, even when a Google key is configured, because
  it allows browsing works with editions in the selected language without
  requiring initial keywords. **Tutti** (all) is not limited to an editorial
  selection: it browses the catalog by language and ISBN; genres use the
  source's subjects. Coverage and classification depend on the catalog and are
  not an exhaustive list of every book.
- Title, author, and ISBN searches use **Google Books when configured**,
  otherwise Open Library, regardless of the books shown in Explore. The
  active source is indicated above the results; errors do not trigger a silent
  fallback.
- Title, author, and ISBN searches return actual editions with a valid ISBN in
  the selected language, using Google Books when configured and Open Library
  otherwise. For ISBN searches, the exact edition takes precedence over the
  language filter. Title, cover, publisher, and year come from the edition.
  Google Books requests up to 40 results by relevance, keeps editions distinct
  by ISBN, and excludes magazines and records marked as eBooks. Open Library
  returns the most recent cataloged edition with an ISBN for each work.
- The book language selector is saved on the device and defaults to Italian.
  It also supports English, French, German, Spanish, and Portuguese. It is
  visible in Explore and search results, but not on personal shelves. The
  interface remains in Italian. Editions are not filtered by country.
- Google Books descriptions come from the volume's details; Open Library
  descriptions come first from the edition and, if absent, from the work. They
  may be in the original language. HTML tags in Google descriptions are
  converted to text.
- **Da leggere** (to read), **In lettura** (reading), and **Letti** (read)
  shelves; percentage progress and ratings.
- Use **Aggiungi libro manualmente** (add book manually) below the grid in
  **La mia libreria** (my library) or in the last search result card in Explore,
  including for books absent from the catalog or without an ISBN. Title and
  author are required; ISBN, genre, publisher, language, year, page count, and
  description are optional. Covers are uploaded from the device (JPEG, PNG, or
  WebP up to 1 MB) and remain available offline, including in the JSON backup.
  Correct details from the book's page using **Modifica libro** (edit book).
- Choose or change the genre in the book's details, even if the catalog already
  provides one. The choice is saved in the library and contributes to statistics
  for read books.
- Reading start and finish dates are saved automatically. They can be edited or
  removed in the book's details. **Da leggere** shows no dates, **In lettura**
  shows only the start date, and **Letti** shows both. When moving a book to
  **In lettura**, the start date is filled with today's date if empty and there
  is no earlier finish date. The finish date is filled only when moving from
  **In lettura** to **Letti** (including via **L’ho finito**, or "I've finished
  it") and only if empty. Dates remain in JSON exports and are not required when
  importing existing libraries.
- **Statistiche** (statistics) uses books on the **Letti** shelf. The estimated
  average divides the pages of books with both dates and a known page count by
  the days covered by those readings, including endpoints and counting
  overlapping days only once. The monthly summary groups completions by finish
  month across all years; genres are ranked by the number of read books with a
  known genre, including books without dates.
- Local browser storage, without an account or cloud synchronization.
- JSON export and import from the library. Imports merge books and update
  entries with the same identifier: export a backup first if needed.
- Installation through the browser on supported devices; instructions are
  available via **Installa app** (install app). The button is hidden when the
  app is open in standalone mode or the browser confirms installation in the
  current tab.

The library starts empty: recommendations are not already added books. Clearing
browser data can cause data loss, so export regularly. Books from different
editions or catalogs may appear as separate entries.

Covers come from the volume's provider. Search uses only the cover associated
with the selected edition, without falling back to a cover in another language.
The selected language applies both to Explore and to online text searches.
Pages contain at most 40 Google Books records or 24 Open Library works:
language, ISBN, and format filters may reduce the number of books shown.
Explore automatically scans up to five pages to try to collect at least 20
distinct editions, without expanding to other languages. Google searches
continue to exclude records marked as eBooks.

**Carica altri libri** continues from the point reached. Short pages are not
automatically treated as the end: source totals are also checked, and the
offset advances by the number of records received, not the number of books
shown. Previously saved books are not changed: new searches identify books by
edition, preserving any previously saved works separately.

Text searches show a message if no edition with an ISBN matches the language,
without expanding the search to other languages. ISBN searches show a message if
the code is not cataloged. Descriptions loaded online are saved for offline use
when adding a book, changing its shelf, updating progress, or assigning a
rating. Explore and new searches require a connection; saved shelves and
previously stored descriptions remain available offline. Web fonts are
optional and have local fallbacks.

## Verification and resources

```sh
npm test
npm run build
```

`npm run icons` regenerates PNG icons from the source SVG using Sharp.
No backend service is required. Search queries are sent to the active provider,
Google Books or Open Library; covers and fonts require connections to their
respective public providers. Books saved from either provider remain available;
an already stored Google description does not require another request.
Tests use a dummy key and mock Google responses without consuming quota.
Verification against the real catalog requires a valid key configured locally;
mock-data tests are not a substitute.

At installation time, `npm audit` reports four moderate transitive warnings in
the Workbox build chain (`glob`/`minimatch`), not in runtime dependencies. Do not
automatically run `npm audit fix --force`: it proposes a PWA plugin downgrade
that is incompatible with Vite 8.
