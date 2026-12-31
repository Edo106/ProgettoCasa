---
title: ProgettoCasa
description: Aggregatore mobile-first di annunci immobiliari e aste
---

Aggregatore di annunci di case in vendita, ottimizzato mobile-first e responsive da smartphone a desktop.

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS
- Prisma ORM + PostgreSQL
- Configurazione base PWA (manifest, icone, meta)

## Avvio in locale

1. Installa le dipendenze:

```bash
npm install
```

2. Configura l'ambiente:

```bash
cp .env.example .env
```

3. Configura `DATABASE_URL` nel file `.env` con un database PostgreSQL. Per
   mostrare un recapito nella pagina Contatti, imposta anche `CONTACT_EMAIL`
   con l'indirizzo email pubblico; se non è impostato o non è valido, la pagina
   indica che il recapito non è disponibile.

4. Applica la migration:

```bash
npx prisma migrate dev --name init
```

5. Popola il database con annunci di esempio:

```bash
npm run prisma:seed
```

6. Avvia il server di sviluppo:

```bash
npm run dev
```

Apri [http://localhost:3000](http://localhost:3000) per consultare le aste.
Gli annunci di case in vendita sono disponibili nella sezione `/annunci`.

## Autenticazione

Gli annunci restano pubblici. I visitatori possono registrarsi con email e
password (almeno 12 caratteri) oppure accedere con Google. Per gli account con
password è richiesta la verifica dell'email; se ti registri di nuovo con un
indirizzo non ancora verificato, viene inviata una nuova email di verifica. È
disponibile anche il recupero della password.

Gli utenti autenticati possono salvare o rimuovere gli annunci di case dalla
pagina di dettaglio e ritrovarli nella sezione **Preferiti** del proprio account.
I preferiti sono personali e rimangono disponibili dopo la disconnessione.

1. Configura PostgreSQL e `DATABASE_URL`, quindi applica tutte le migration:

   ```bash
   npx prisma migrate deploy
   npm run prisma:generate
   ```

2. Nel file `.env` imposta:
   - `BETTER_AUTH_URL`: l'URL pubblico del sito, per esempio `http://localhost:3000` in locale.
   - `BETTER_AUTH_SECRET`: un segreto casuale di almeno 32 caratteri. Puoi generarlo con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
   - `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`: credenziali OAuth di un'applicazione web configurata in Google Cloud.
   - `AUTH_EMAIL_PROVIDER`: `microsoft` (predefinito) oppure `resend`.
   - `AUTH_EMAIL_FROM`: indirizzo della casella Outlook personale per Microsoft; per Resend, mittente di un dominio verificato, per esempio `ProgettoCasa <accesso@tuo-dominio.it>`.
   - `MICROSOFT_CLIENT_ID`: ID dell'app registrata su Microsoft Entra, se usi Microsoft.
   - `MICROSOFT_TOKEN_ENCRYPTION_KEY`: chiave esadecimale di 32 byte per cifrare il refresh token Microsoft. Generala con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` e conservala come segreto.
   - `RESEND_API_KEY`: chiave API, necessaria solo se usi Resend.
   - `CONTACT_EMAIL`: indirizzo pubblico mostrato nella pagina Contatti (facoltativo).

3. In Google Cloud autorizza l'URI di callback
   `http://localhost:3000/api/auth/callback/google` per lo sviluppo e
   `https://<tuo-dominio>/api/auth/callback/google` per la produzione.
   Configura anche la schermata di consenso OAuth e gli eventuali utenti di test.
4. Per Microsoft, registra un'app che supporti account Microsoft personali, abilita
   i flussi client pubblici e configura i permessi delegati Microsoft Graph
   `Mail.Send` e `User.Read`. Dopo aver applicato le migration, esegui
   `npm run email:connect`, apri l'indirizzo e inserisci il codice mostrato;
   accedi con la casella indicata in `AUTH_EMAIL_FROM`. Il refresh token viene
   cifrato e salvato nel database. Se l'autorizzazione viene revocata o scade,
   ripeti il collegamento. Conserva stabile la chiave di cifratura: se cambia,
   occorre collegare nuovamente l'account.
5. Su Vercel imposta le stesse variabili con URL e credenziali di produzione,
   applica le migration al database e ridistribuisci l'applicazione. Imposta
   `CONTACT_EMAIL` se vuoi mostrare il recapito pubblico. Non inserire segreti
   nei file tracciati da Git. Esegui `npm run email:connect` in un ambiente
   sicuro con accesso al database di produzione e con gli stessi `DATABASE_URL`,
   `MICROSOFT_CLIENT_ID`, `MICROSOFT_TOKEN_ENCRYPTION_KEY` e `AUTH_EMAIL_FROM`
   configurati in produzione. Per mantenere Resend durante la migrazione, imposta
   esplicitamente `AUTH_EMAIL_PROVIDER=resend`. Non è previsto un fallback
   automatico tra provider.

Le email vengono inviate in background: controlla i log del server se la
consegna fallisce. Il limite di richieste per l'autenticazione è memorizzato
nel database. Su Vercel usa l'indirizzo IP fornito dal proxy Vercel; negli altri
ambienti tutte le richieste condividono il limite, salvo un'integrazione con un
proxy attendibile. Non esporre un'istanza di produzione dietro un proxy non
configurato.

Se compare «Impossibile verificare la sessione», il controllo della sessione
non è riuscito: non significa necessariamente che l'account non esista. Il
link «Accedi» resta disponibile, ma se anche l'accesso fallisce controlla i
log del server, la connessione PostgreSQL e che tutte le migration siano state
applicate. Verifica inoltre `BETTER_AUTH_URL` e `BETTER_AUTH_SECRET` nella
configurazione dell'ambiente. Per registrazione e recupero password controlla
anche la configurazione e la consegna delle email; per Google verifica le
credenziali OAuth e l'URI di callback.

Se PowerShell blocca `npm.ps1`, sostituisci `npm` con `npm.cmd` e `npx` con
`npx.cmd` nei comandi sopra.

## Script utili

- `npm run dev` – sviluppo
- `npm run build` – genera Prisma Client e crea la build di produzione
- `npm run start` – avvio produzione
- `npm run lint` – linting
- `npm run prisma:generate` – genera Prisma Client
- `npm run prisma:migrate` – esegue migration in sviluppo
- `npm run prisma:seed` – esegue seed database

## Aste immobiliari

La pagina iniziale reindirizza a `/aste`, che mostra gli annunci immobiliari raccolti dal Portale delle
Vendite Pubbliche e da Astalegale. Consente di cercare per provincia, città o indirizzo
e di filtrare per città, prezzo e data
e rimanda agli annunci originali delle fonti disponibili.
Mostra solo le vendite con data futura e senza esito registrato; gli annunci
senza data verificabile o con un esito sono esclusi.
Durante l'importazione, le aste già iniziate quando viene elaborata la pagina
sono scartate. Gli annunci senza data restano nel database ma non sono mostrati.

1. Configura `DATABASE_URL` nel file `.env` per il database PostgreSQL.
   Per abilitare la vista mappa configura anche `MAPTILER_API_KEY` con una
   chiave MapTiler Geocoding API sul server. L'apertura della mappa invia gli
   indirizzi pubblici degli annunci della pagina corrente a MapTiler e può
   comportare costi o limiti del servizio: configura quote adeguate per la
   chiave. Le risposte sono mantenute in cache per 24 ore. Le posizioni sono indicative; gli
   annunci senza indirizzo, città o risultato di geocodifica non sono mostrati
   sulla mappa, ma restano disponibili nell'elenco. La mappa usa le tessere
   OpenStreetMap e mostra la stessa pagina e gli stessi filtri dell'elenco.
2. Applica le migration e genera il client Prisma:

   ```powershell
   npx prisma migrate deploy
   npm run prisma:generate
   ```

3. Esegui un aggiornamento:

   ```powershell
   npx tsx scripts/sync-auctions.ts
   ```

L'aggiornamento può richiedere molto tempo perché i portali restituiscono molte
pagine. Le inserzioni che Astalegale collega allo stesso annuncio PVP sono
mostrate una volta sola, mantenendo entrambi i collegamenti originali. Gli
annunci non collegati esplicitamente restano distinti: un indirizzo uguale non
basta a stabilire che si tratti dello stesso lotto e della stessa vendita.
La pagina non mostra annunci prima del primo aggiornamento completato.
Se gli annunci cambiano durante la lettura delle pagine, l'aggiornamento prosegue
ma alcuni risultati potrebbero mancare; eventuali duplicati vengono uniti.
Se Astalegale non risponde o restituisce un errore, vengono pubblicati i risultati
PVP e gli eventuali annunci Astalegale già acquisiti, con un avviso nella pagina.
Se un aggiornamento fallisce, conserva gli ultimi risultati pubblicati e mostra
un avviso; i risultati più vecchi di 24 ore sono segnalati come non aggiornati.
Il comando restituisce un codice di errore in caso di fallimento.

Il workflow GitHub Actions `Sync auction listings` esegue automaticamente
l'aggiornamento ogni giorno alle 03:00 UTC e applica prima le migration
pendenti. Per abilitarlo, aggiungi `DATABASE_URL` come secret del repository
GitHub (`Settings > Secrets and variables > Actions`), usando l'URL del database
di produzione. Puoi avviare un aggiornamento anche manualmente dalla scheda
`Actions` selezionando `Sync auction listings` e `Run workflow`.

### Ripristino della migration source links

Se il workflow termina con `P3009` per la migration
`20261213122000_add_auction_source_links`, la migration originale è scaduta
per lo statement timeout. La versione corrente rimuove il timeout, ma Prisma
non la riprova finché il tentativo fallito rimane registrato nel database.

Il ripristino seguente è un'operazione **una tantum** sul database interessato,
non va eseguita automaticamente dal workflow:

1. Ferma sincronizzazioni e altre scritture sulle aste, esegui un backup
   verificato e controlla nel database lo stato della migration e degli oggetti
   che potrebbe aver creato. Ad esempio, con `psql`:

   ```sql
   SELECT migration_name, started_at, finished_at, rolled_back_at, logs
   FROM "_prisma_migrations"
   WHERE migration_name = '20261213122000_add_auction_source_links';
   \d "public"."AuctionAnnouncement"
   \d "public"."AuctionAnnouncementSource"
   ```

2. Se la migration è parzialmente applicata, ripristina lo schema precedente
   prima di riprovarla. Il blocco seguente elimina la tabella e le colonne
   introdotte dalla migration: usalo **solo** dopo aver verificato che non
   contengano dati da conservare. Se non puoi verificarlo, ripristina il backup
   o riconcilia manualmente i dati e lo schema; non proseguire alla cieca.

   ```sql
   BEGIN;
   SET LOCAL statement_timeout = 0;
   DROP TABLE IF EXISTS "public"."AuctionAnnouncementSource";
   DROP INDEX IF EXISTS "public"."AuctionAnnouncement_snapshotId_identityKey_key";
   ALTER TABLE "public"."AuctionAnnouncement"
     DROP COLUMN IF EXISTS "identityKey",
     DROP COLUMN IF EXISTS "sourceName";
   CREATE UNIQUE INDEX IF NOT EXISTS "AuctionAnnouncement_snapshotId_sourceId_key"
     ON "public"."AuctionAnnouncement"("snapshotId", "sourceId");
   COMMIT;
   ```

3. Solo dopo aver verificato il ripristino dello schema precedente, configura
   `DATABASE_URL` per lo stesso database ed esegui:

   ```powershell
   npx prisma migrate resolve --rolled-back 20261213122000_add_auction_source_links
   npx prisma migrate deploy
   ```

   Verifica che la migration sia completata, riabilita le scritture e avvia
   nuovamente il workflow. Non usare questa procedura per altre migration
   fallite senza prima analizzarne stato e causa.

Il controllo delle pagine e dei duplicati rileva alcune anomalie, ma non
garantisce che il portale restituisca tutte le inserzioni in un'istantanea
coerente mentre i dati cambiano. La copertura completa non è verificata.

## Setup database da Vercel (senza locale)

Se non hai un ambiente locale puoi inizializzare lo schema Prisma dal deploy Vercel con un endpoint temporaneo protetto.

### 1) Variabili ambiente richieste su Vercel

In `Project > Settings > Environment Variables` imposta:

- `DATABASE_URL` (obbligatoria): stringa di connessione reale del database PostgreSQL
- `DB_SETUP_TOKEN` (obbligatoria): token segreto forte usato per autorizzare la chiamata
- `ENABLE_DB_SETUP_ENDPOINT=true` (obbligatoria per abilitare temporaneamente l'endpoint)

Dopo aver salvato le variabili, fai redeploy.

### 2) Esegui setup una sola volta

```bash
curl -X POST "https://<tuo-dominio>/api/db-setup" \
  -H "x-setup-token: <DB_SETUP_TOKEN>"
```

Se va a buon fine l'endpoint esegue `prisma db push --skip-generate` sul database configurato.

### 3) Disattivazione / rollback sicurezza

Subito dopo la prima inizializzazione:

- imposta `ENABLE_DB_SETUP_ENDPOINT=false` (o rimuovila)
- opzionale: ruota o rimuovi `DB_SETUP_TOKEN`

Con endpoint disabilitato la route risponde `404`.
