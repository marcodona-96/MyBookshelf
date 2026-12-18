# MyBookshelf

Libreria personale in italiano, responsive e installabile come PWA.

## Avvio

Richiede Node.js 22.12+ oppure 24+.

```sh
npm install
npm run dev
```

Il terminale mostra l'indirizzo locale. Per la versione installabile e offline:

```sh
npm run build
npm run preview
```

In produzione pubblicare il contenuto di `dist` su HTTPS. Il service worker
viene generato solo durante la build. Dopo una prima visita online, l'interfaccia
e la libreria locale sono consultabili offline; le copertine già caricate vengono
memorizzate nella cache. La ricerca e il caricamento di nuove trame richiedono rete.

## Attivare Google Books

Google Books diventa la fonte delle ricerche per titolo, autore e ISBN quando
è configurata una chiave API. Esplora continua a sfogliare Open Library.
Senza chiave anche la ricerca usa Open Library e mostra esplicitamente
"Catalogo limitato": per alcuni titoli, come *I fratelli Karamazov*, questa fonte
non censisce molte delle edizioni italiane disponibili sul mercato.
Una correzione del filtro lingua non può aggiungere dati che mancano alla fonte.

1. Aprire [Google Cloud Console](https://console.cloud.google.com/), creare o
   selezionare un progetto.
2. Nella [libreria API, Books API](https://console.cloud.google.com/apis/library/books.googleapis.com)
   premere **Abilita**.
3. In [API e servizi > Credenziali](https://console.cloud.google.com/apis/credentials)
   scegliere **Crea credenziali > Chiave API**.
4. Modificare la chiave:
   - **Restrizioni delle applicazioni: Siti web**.
   - Autorizzare solo gli indirizzi usati, ad esempio:
     `http://127.0.0.1:4173/*` per l'anteprima,
     `http://127.0.0.1:5173/*` per lo sviluppo,
     e, se si usa localhost, i corrispondenti `http://localhost:4173/*` e
     `http://localhost:5173/*`.
   - In produzione aggiungere il proprio dominio HTTPS, non un'autorizzazione
     generica a tutti i siti.
   - **Restrizioni API: Limita chiave > Books API**.
5. Inserire la chiave solo nel file locale `.env.local`, già predisposto nel
   progetto. Per una nuova copia del progetto usare `.env.example` come modello.

   ```dotenv
   VITE_GOOGLE_BOOKS_API_KEY=la_tua_chiave
   ```

6. La configurazione è letta da Vite all'avvio o durante la build:
   - Con `npm run dev`: arrestare e riavviare quel server.
   - Con l'anteprima: eseguire `npm run build`, poi avviare `npm run preview`
     se non è già attivo, e ricaricare l'app quando il service worker si aggiorna.
   - In produzione: impostare la variabile prima della build e distribuire
     nuovamente `dist`.
7. Eseguire una ricerca e controllare che l'intestazione indichi
   **DAL CATALOGO GOOGLE BOOKS**, non Open Library.

La chiave usata da un frontend è visibile nel browser: non è un segreto server.
Le restrizioni sui siti e sulla sola Books API sono indispensabili. Non
incollare la chiave in chat, non inserirla nel codice e non commettere
`.env.local` (è già escluso da `.gitignore`). Monitorare la quota in Google Cloud;
non è garantita una quantità fissa di richieste gratuite.

Un errore 429 segnala quota esaurita; 400/401/403 richiedono di controllare
chiave, attivazione API, referrer e quota. L'app mostra l'errore e **non**
lo maschera con i risultati di un altro provider. Per tornare intenzionalmente
al catalogo Open Library, svuotare la variabile e riavviare/ricostruire l'app.

## Ricerca per ISBN

Usare lo stesso campo **Titolo, autore o ISBN**, quindi premere Invio o la lente.
Il campo si trova nella sezione del catalogo. Nella libreria personale e negli
scaffali filtra solo i libri salvati, senza ricerche online neppure con Invio
o con la lente. Per cercare online, aprire Esplora.
Sono accettati ISBN-10 e ISBN-13, con spazi o trattini, anche con prefisso:
`978-88-043-7631-6`, `8804376317` oppure `ISBN-13: 9788804376316`.
La cifra di controllo viene verificata prima di contattare il catalogo:
un codice errato mostra un messaggio e il pulsante **Correggi ISBN**.
Un titolo numerico breve, come `1984`, rimane una ricerca per titolo.

Entrambi i provider usano il filtro specifico `isbn:` e i risultati vengono
verificati anche lato app: nessun ripiego su un'altra edizione dello stesso libro.
ISBN-10 e ISBN-13 equivalenti sono riconosciuti come la stessa edizione, anche
quando il catalogo riporta solo uno dei due formati. Se la prima richiesta non
trova corrispondenze esatte, l'app interroga lo stesso catalogo anche con il
formato equivalente (per esempio `9788863113853` e `8863113858`). Gli ISBN-13
con prefisso `979` non hanno un equivalente ISBN-10. Errori di rete, quota o
autorizzazione vengono segnalati senza tentativi con altri codici.

Per una ricerca ISBN il filtro lingua è intenzionalmente disattivato: il codice
identifica già un'edizione precisa. Viene mostrata la lingua effettivamente
indicata dalla fonte, se disponibile. Restano valide le esclusioni Google di riviste e record
segnalati come eBook. La copertura dipende sempre dal catalogo attivo.

L'ISBN funziona anche come filtro dei libri già salvati nella libreria locale,
senza richieste di rete.

## Funzioni

- Esplora carica libri dal catalogo online nella lingua selezionata, non da una
  lista fissa. I generi avviano nuove interrogazioni online; **Carica altri libri**
  permette di sfogliare altre pagine, anche nelle ricerche per titolo/autore.
  La griglia Esplora non mostra gli ISBN: restano nella scheda del libro,
  nei risultati di ricerca e nella libreria personale.
  I duplicati tra pagine sono esclusi per identificativo e ISBN equivalente.
  Cambiare lingua/paese o genere riparte dalla prima pagina; le risposte delle
  richieste precedenti vengono ignorate. Un errore sulle pagine successive
  conserva i libri già caricati e permette di riprovare la stessa pagina.
- **Esplora usa Open Library**, anche con una chiave Google configurata, perché
  consente di sfogliare le opere con edizioni nella lingua scelta senza imporre
  parole chiave iniziali. **Tutti** non è limitato a una selezione editoriale:
  sfoglia il catalogo per lingua e ISBN; i generi usano i soggetti della fonte.
  La copertura e la classificazione dipendono dal catalogo, non sono un elenco
  esaustivo di tutti i libri esistenti.
- Le ricerche per titolo, autore e ISBN continuano a usare **Google Books quando
  configurato**, altrimenti Open Library, indipendentemente dai libri mostrati
  in Esplora. La fonte attiva è indicata sopra i risultati; non c'è un ripiego
  silenzioso in caso di errori.
- Ricerca per titolo/autore/ISBN in Google Books quando configurato, altrimenti
  Open Library, di vere edizioni nella lingua selezionata e dotate di ISBN
  valido. Per l'ISBN prevale l'edizione esatta sul filtro lingua.
  Titolo, copertina, editore e anno provengono dall'edizione.
  Google Books richiede fino a 40 risultati per pertinenza, mantiene le edizioni
  distinte per ISBN ed esclude i record segnalati come eBook e le riviste.
  Open Library restituisce l'edizione più recente censita con ISBN per opera.
- Selettore lingua/paese dei libri, salvato sul dispositivo, inizialmente
  Italiano / Italia. Supporta anche inglese (Regno Unito e Stati Uniti), francese
  (Francia), tedesco (Germania), spagnolo (Spagna) e portoghese (Portogallo).
  Visibile nella sezione Esplora il catalogo e nei risultati di ricerca, non
  negli scaffali personali.
  L'interfaccia resta in italiano; la lingua filtra le edizioni, mentre il paese
  selezionato non certifica distribuzione o disponibilità locale.
- Le trame Google Books vengono dalla scheda del volume; quelle Open Library
  prima dall'edizione e, quando assenti, dall'opera. Possono essere nella lingua
  originale. I tag HTML delle descrizioni Google sono convertiti in testo.
- Scaffali Da leggere, In lettura e Letti; progresso percentuale e valutazione.
- In **La mia libreria**, usa **Aggiungi libro manualmente** anche per i libri
  non presenti nel catalogo o privi di ISBN. Titolo e autore sono obbligatori;
  puoi aggiungere ISBN, genere, editore, lingua, anno, numero di pagine e trama.
  La copertina si carica dal dispositivo (JPEG, PNG o WebP fino a 1 MB) e resta
  disponibile offline, anche nel backup JSON. Puoi correggere i dati dalla scheda
  del libro con **Modifica libro**.
- Puoi scegliere o modificare il genere nella scheda del libro, anche se il
  catalogo ne indica già uno. La scelta viene salvata nella libreria e
  contribuisce alle statistiche dei libri letti.
- Le date di inizio e fine lettura si salvano automaticamente. Puoi modificarle
  o rimuoverle nella scheda. **Da leggere** non mostra date, **In lettura** mostra
  solo l'inizio e **Letti** le mostra entrambe. Entrando in **In lettura**,
  l'inizio si compila con la data di oggi se il campo è vuoto e non c'è una data
  di fine precedente. La fine si compila solo passando da **In lettura** a
  **Letti** (anche con **L’ho finito**) e solo se il campo è vuoto. Le date restano
  nell'esportazione JSON e non sono richieste per importare librerie esistenti.
- **Statistiche** usa i libri nello scaffale **Letti**. La media stimata divide
  le pagine dei libri con entrambe le date e un numero di pagine noto per i giorni
  coperti da quelle letture, estremi inclusi e senza contare due volte i giorni
  sovrapposti. Il riepilogo mensile raggruppa le conclusioni per mese di fine
  (sommando tutti gli anni); i generi sono ordinati per numero di libri letti
  con genere noto, anche senza date.
- Salvataggio locale nel browser, senza account o sincronizzazione cloud.
- Esportazione/importazione JSON dalla libreria. L'importazione unisce i libri e
  aggiorna quelli con lo stesso identificativo: esportare prima una copia se serve.
- Installazione tramite il browser su dispositivi compatibili; istruzioni
  disponibili con il pulsante “Portami con te”.

La libreria parte vuota: i consigli non sono libri già aggiunti. I dati possono
andare persi cancellando i dati del browser: usare regolarmente l'esportazione.
I libri di edizioni/cataloghi diversi possono apparire come voci separate.
Le copertine arrivano dal provider del volume. Nella ricerca si usa solo quella associata
all'edizione selezionata, senza ripiego sulla copertina di un'altra lingua.
La lingua selezionata si applica sia a Esplora sia alle ricerche online per testo;
il paese selezionato non garantisce disponibilità commerciale.
Le pagine sono di massimo 40 record Google Books o 24 opere Open Library:
i filtri per lingua, ISBN e formato possono ridurre il numero di libri mostrati.
Esplora scorre automaticamente fino a cinque pagine per cercare di raccogliere
almeno 20 edizioni distinte, senza allargare la lingua. Le ricerche Google
continuano a escludere i record segnalati come eBook.
**Carica altri libri** continua dal punto raggiunto. Le pagine corte non sono
considerate automaticamente la fine: si controllano anche i totali della fonte
e si avanza del numero di record ricevuti, non del numero di libri mostrati.
I vecchi libri salvati non vengono modificati: le nuove ricerche identificano i
libri per edizione, preservando separatamente eventuali opere salvate in precedenza.
Nelle ricerche per testo, se nessuna edizione con ISBN corrisponde alla lingua,
viene mostrato un messaggio senza allargare la ricerca ad altre lingue.
Nelle ricerche ISBN viene mostrato un messaggio se il codice non è censito.
Le trame caricate online sono salvate per l'offline quando si aggiunge il libro,
si cambia scaffale, si aggiorna il progresso o si assegna una valutazione.
Esplora e le nuove ricerche richiedono una connessione; gli scaffali salvati e
le trame già memorizzate restano consultabili offline.
I font web sono opzionali e hanno alternative locali.

## Verifica e risorse

```sh
npm test
npm run build
```

`npm run icons` rigenera le icone PNG dall'SVG sorgente con Sharp.
Nessun servizio backend richiesto. Le query di ricerca vengono inviate al provider
attivo, Google Books oppure Open Library; copertine e font richiedono connessioni
ai rispettivi fornitori pubblici. I libri salvati con entrambi i provider restano
consultabili; una trama Google già memorizzata non richiede una nuova richiesta.
I test impostano una chiave fittizia e simulano le risposte Google senza consumare
la quota. La verifica del catalogo reale richiede una chiave valida configurata
localmente: non è sostituita dai test con dati simulati.

Al momento dell'installazione, `npm audit` segnala quattro avvisi moderati
transitivi nella catena di build di Workbox (`glob`/`minimatch`), non nelle
dipendenze runtime. Non applicare automaticamente `npm audit fix --force`:
propone un downgrade del plugin PWA incompatibile con Vite 8.
