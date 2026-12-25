# CLAUDE.md

Projektregler för Jarvis — personlig hubb (företag, kapital, kvitton, kraft).

## Stack (verifierad, inte gissad)

Next.js 16 App Router · React 19 · TypeScript strict · Tailwind CSS **v4** ·
Konsta UI **v5** · liquidglass-tailwind · `@anthropic-ai/sdk`.

## Tailwind v4 + Konsta v5 — läs detta innan du rör CSS

Konsta v5 konfigureras **CSS-först**. Det finns ingen `tailwind.config.js` och
ingen `konsta/config`-export; båda hörde till Konsta v3/v4 på Tailwind v3. Äldre
guider på nätet (och capgo-skillens ursprungliga setup-avsnitt) är skrivna för den
gamla världen.

All temakonfiguration ligger i `app/globals.css`:

```css
@import 'tailwindcss';
@import 'konsta/react/theme.css';
@plugin 'liquidglass-tailwind';
@source '../node_modules/konsta/react';   /* annars skakas Konstas klasser bort */

@theme { --color-brand-primary: #5cb8ff; }
```

**Konsta omdefinierar `dark`-varianten** till `&:where(.dark, .dark *)`. Därför
har `<html>` klassen `dark` i `app/layout.tsx`. Tas den bort hamnar hela appen i
ljust läge oavsett systemtema — och `<App dark>` räcker inte, den styr bara
huruvida Konsta *genererar* `dark:`-klasserna.

`.ambient` ligger på `z-index: -10` och `body` måste därför vara
`background: transparent`. Sätter man en bakgrund på `body` målas den över
ambient-gradienten och allt glas blir grått. Ambienten renderas av `<Shell>`
(och av inloggningssidan), inte av layouten — den måste ligga inuti det
`data-tron`-satta trädet för att ärva skärmens accent.

### Fem fällor som kostat tid, i tur och ordning

1. **`@theme`-tokens bakas in som literaler.** Tailwind v4 kan expandera
   `--color-primary` till ett hexvärde i utvecklingsbygget men lämna det som
   `var(--k-color-primary)` i produktionsbygget. Skriver man bara om det ena
   ledet blir appen rätt lokalt och fel i skarpt läge. Därför sätter
   varje `[data-tron]`-block **både** `--k-color-*` och `--color-*`. En accent som
   ska gå att byta får aldrig ligga i `@theme` — den ligger som vanlig custom
   property på en wrapper.
2. **Skriv aldrig `-webkit-backdrop-filter` efter `backdrop-filter`.**
   Lightning CSS deduperar paret och behåller den sista deklarationen. Blir
   det den prefixade försvinner effekten helt i Chromium, som inte längre
   stöder aliaset — verifierat: `-webkit-backdrop-filter` ensamt ger
   `backdropFilter: none`. Skriv bara standardegenskapen; Lightning CSS
   prefixar själv.
3. **En `border-box`-bakgrund målas under hela elementet**, inte bara i ramen.
   Kortens ljuskant lyste därför igenom den tunna fyllningen och gjorde dem
   grå. Kanten är nu en urstansad ring på `::after` (`mask … exclude`). Lägg
   aldrig masken på ett element som själv har `backdrop-filter`.
4. **Tabbaren (`Flikrad`) ligger på `z-30`, under arken.** Konstas `Sheet` är `z-40`. När
   tabbaren också låg där täckte den Spara-knappen på varje telefon, och
   appen gick inte att använda i tre månader utan att något larmade.
5. **Lägg aldrig ett `Sheet` inuti ett `Block`.** Block är `relative z-10` och
   har egen stacking context, så arket hamnar under tabbaren oavsett z-index.
   Rendera arket som syskon till blocket.

## Designspråk — Tron

En färg per område, aldrig blandade i samma vy. Det är inte en stilgrej: i
filmerna äger varje rutnät exakt en färg, och det är det som gör bilderna
läsbara trots att nästan allt är svart.

| `data-tron` | Accent | Fyllning | Skärmar | Betyder |
|---|---|---|---|---|
| `bla` | `#5cb8ff` | `#2f8bd8` | Hem, Företag, Konto, Jarvis | bolaget |
| `gron` | `#45e08f` | `#21b972` | Kapital | egna pengar |
| `lila` | `#bd8cff` | `#8f3cf0` | Kvitton | det som köps |
| `rod` | `#ff5257` | `#e5303c` | Kraft | kroppen |

De fyra fyllningarna är prövade mot varandra i alla par på `#0d1218`: sämst ΔE 8,3
(deuteranopi) och 20,1 (normalseende), alltså över golven på 8 och 15. Blått och lila
är paret som ligger närmast; drar man dem mot varandra faller provet. **Ändras en
färg ska alla fyra valideras om.** Varje block i `globals.css` sätter samma lista av
variabler, och `FARG` i `components/Rymd.tsx` ska följa `--accent`.

`--upp` är färgen för något som gått upp. Den är accenten överallt utom på den röda
skärmen, där den är vit: en ökning i rött hade lästs som ett minus.

Accenten sätts av `<Shell>` via `data-tron` på en wrapper och byts per rutt.
**Hem är det namngivna undantaget från en-färg-per-skärm**: sektionerna för Kapital,
Kraft och Mat ligger i varsitt eget `data-tron`, så att varje block bär sin egen
rutts färg.

Sidans svarta är blåsvart (`#07090c`), aldrig `#000` — glöden behöver något att
falla av i.

## Designregler

1. **`<App theme="ios">` genomgående.** Aldrig `material`, aldrig `parent`.
2. **Glas läggs aldrig direkt på glas.** Nästlat innehåll inuti ett
   `GlassCard` använder `<Inset>` (`.well`), som saknar kortets ljuslogik —
   det är just frånvaron som gör att hierarkin läses. På mörkt går nästlade
   ytor **ljusare**, inte mörkare; man kan inte gå under svart.
3. **Ljus sitter på kanter, aldrig i kroppen.** Ett kort är en mörk yta med en
   ljusare överkant, inte en ljus platta. Pluginets `.glass-card` gör tvärtom
   och används inte. Ytorna definieras i `app/globals.css`: `.pane` (kort),
   `.well` (inuti kort), `.glas` (navigation), `.lins` (vald flik) och
   `.k-sheet` (ark). Toningar i ett kort har höjd i px, aldrig i procent:
   i en lång lista blir procenten en grå platta.
4. **Högst två backdrop-filter per skärm.** Appen låg på 15–22 och hackade.
   Korten i rullflödet har medvetet inget filter — de ligger på ambientlagret,
   inte på rullande innehåll, så det finns ingenting att sudda. Filtren är
   reserverade för `.glas`: flikraden och toppknappen. Är ett ark öppet har
   arket filtret och de två släcks. `test/e2e/glas.spec.mjs` räknar dem.
5. **Svensk text överallt** i gränssnittet. Kod, typer och kommentarer på svenska
   där de beskriver domänen; engelska där de beskriver tekniken.
6. **Siffror är `tnum`** (tabulära) så de inte hoppar när värdet ändras.
7. **Ingen påhittad data.** Saknas en kurs ska gränssnittet säga att den saknas,
   inte fylla i något rimligt. Samma sak när kvittots rader inte summerar till
   totalen: visa avvikelsen.

## Glaset i rörelse

- **Brytningen sker i `.lins`, inte i bakgrunden.** SVG-filter i
  `backdrop-filter` ritas bara av Chromium, och appen används på iPhone. Linsen
  bär därför en förstorad kopia av raden, motförskjuten så att den ligger över
  originalet. Bana och kopia måste ha samma tid och kurva, annars glider de isär.
- **`Flikrad` ligger i layouten, inte i `<Shell>`.** Den måste överleva sidbytet,
  annars finns det inget läge att glida ifrån.
- Allt som glider använder `--fjader` och bara `transform`. Animera aldrig
  suddningens radie.
- Rullstyrd CSS (`animation-timeline`) får bara vara en förbättring bakom `@supports`.
  Den saknas på iPhone före iOS 26. Kortens resning och diagrammen går via `<Infallning>`.
- `.tryck` och `.btn-tron` tänds där fingret landar, via `<Tryckljus>`.
- `.topprad` ligger direkt i `<Page>`. En `sticky` i en egen wrapper rullar bort.

## Rörelse

- **Förvalet är full rörelse, även när telefonen har Minska rörelse påslaget.** Det
  valet släckte tyst allt i appen, och ägaren bad om rörelsen två gånger innan
  orsaken hittades. På Konto går det att välja Följ enheten (`lib/rorelse.ts`, kaka,
  `html[data-rorelse]`). Skriv aldrig en egen `prefers-reduced-motion` runt en
  animation; den enda regeln står i `globals.css` och gäller bara den som valt det.
- `<Infallning>` märker ett kort med `data-in` när det kommer i bild. Det som syns när
  appen öppnas märks aldrig: siffrorna ska gå att läsa direkt. Ett kort är fullt
  synligt utan märket.
- Diagram växer med `.fyll`, `.vax` och `.avtack` inne i ett märkt kort. `Siffra`
  fäller om ett tal när det ändras, aldrig första gången.
- `data-svav` på ett element gör att det vrids med kärnan. Värdet är djupet i px.
- Prova i WebKit också, inte bara i Chromium. `webkit2gtk-driver` går att installera
  med apt och kör samma motor som Safari. Det ersätter inte en riktig iPhone.
- `apple-mobile-web-app-capable` måste stå i `app/layout.tsx`. Next skriver bara taggen
  utan prefix, och då struntar iPhone i `statusBarStyle`.

## Rummet och kärnan

`components/Rymd.tsx` ritar golvet, dammet och 3D-kärnan i ett enda WebGL2-lager
mellan `.ambient` och innehållet. Motorn är egen (`lib/karna/motor.ts`), inget
bibliotek.

- **Ligger i layouten**, så att kärnan flyger och byter form mellan flikarna.
  Varje skärm har exakt en synlig plats åt den: `data-karna` (värdet är
  ljusstyrkan). `<Shell>` lägger den i rubriken; Hem har `egenKarna` och
  lägger den i `Reactor`.
- **Kärnan betyder ingenting, ringen gör det.** Formerna i `lib/karna/former.ts`
  föreställer skärmen, aldrig en siffra. Nya former ska ha `PUNKTER` punkter
  längs linjer och rymmas inom 1,25.
- **Den ritas som heldragna linjer, aldrig som prickar.** Prickar i rad ser korniga ut så fort
  formen vrids. Varje bit har rundade ändar och blandas med `gl.MAX`, så att skarvar aldrig
  blir dubbelt ljusa. Det som skiljer sig mellan punkter (`ordning()`) måste ändras långsamt längs
  linjen, annars slits den sönder på vägen till nästa form.
- **Klockan är motorns egen** och tar högst `LANGST` ms per bild. Är telefonen upptagen
  saktar rörelsen in i stället för att hoppa.
- **Starten går före.** Motorn hämtas efter att sidan är klar, första sidan
  animeras inte (`data-byte` sätts först vid ett flikbyte), och inget innehåll
  får vänta på den.
- **Den ska kosta lite:** 60 bilder i sekunden när kärnan syns, 30 när den rullats bort, paus när ett ark är
  öppet eller appen är dold. Hinner telefonen inte med sänks upplösningen till 1,5, aldrig lägre, sedan
  antalet bilder. Rummet stannar aldrig av sig självt. Har man valt Följ enheten
  och den har Minska rörelse ritas en enda bild. Konto, Prova anslutningarna, säger vilket läge som gäller.
- Kärnan samlar sig ur dammet när appen öppnas, vajar långsamt i vila, drar med i
  rullningen och far isär när man trycker på den. Lutning efter telefonen är
  frivillig, eftersom iPhone frågar om lov.
- Utan WebGL2 står `.ambient` och inloggningens CSS-golv kvar.
- Infällningen av sidor och kort använder `backwards`, aldrig `both`: en
  kvarvarande `transform` fångar in ark och klistrade rader.
- Lägesrapporten på Hem (`lib/lagesrapport.ts`) säger högst tre saker som går att
  göra något åt, och bara sådant det finns siffror för.
- **Aldrig lutning eller skala på en lång lista.** Den räknas på hela kortets höjd och
  kastar listan över rubriken. Kort med fler än fem rader får `res-upp-lang`.
  `test/e2e/langlista.spec.mjs` vaktar det.
- `test/e2e/rymd.spec.mjs` vaktar reservlägena.

## Diagram

Reglerna står i `components/charts.tsx` och gäller varje nytt diagram:

- **Kategoristaplar bär EN färg — skärmens accent.** Matkategorier, innehav och
  exponeringar är *nominella*: att färga dem olika spenderar identitetskanalen
  på att upprepa det stapellängden redan visar. Femton färger var fel svar på
  rätt fråga. Etiketten (ikon + text) bär identiteten, längden bär storleken.
- **`TIER_COLORS` är den enda äkta flerseriepaletten.** En divergerande skala
  med en kall och en varm pol och en neutral mitt:
  `#0aa6c4` (satsa) · `#666b73` (neutralt) · `#ff410d` (skär ner). Validerad
  mot glasytan `#151A21` i mörkt läge — alla tre i ljushetsbandet, kontrast
  ≥ 3:1, sämsta par ΔE 12,5 (protanopi) och 17,9 (normalseende), alltså över
  golvet på 15. **Ändras den ska den valideras om** med
  `scripts/validate_palette.js` ur dataviz-skillen.
- Varje stapel och segment är alltid direktmärkt med text.
- Ingen paj/donut. Vågräta staplar, sorterade fallande.
- En skala per diagram. Aldrig två y-axlar.
- Diagrammen är egen SVG och ritas i sin riktiga bredd. Ett utdraget `viewBox` gör punkten till en ellips.
  Enda undantaget från "inget bibliotek" är handelsgrafen (se nedan).
- Text bär textfärg, aldrig seriefärgen.
- **Negativa värden ritas nedåt från en nollinje, i `#ff6b4a`.** Ett diagram som
  klampar alla staplar uppåt får en förlustmånad att se ut som en liten vinst.
- 2 px mellanrum mellan intilliggande fyllningar, 4 px rundade dataändar,
  2 px linjer, markörer minst 8 px.
- Glöd runt en linje i SVG är bredare, svagare linjer under den, aldrig ett suddfilter: telefonens
  processor räknar om filtret för varje bild medan linjen växer.
- `Reactor` är nollpunktsmätaren på Hem, runt kärnan: månadens täckningsbidrag mot de fasta
  kostnaderna, där hela varvet är nollpunkten och ett andra varv är vinsten.
  Saknas fasta kostnader ritas ingen mätare — en tom ring hade påstått att
  nollpunkten var noll.

## Anthropic-anrop

- Modell: `claude-opus-5` (konstanten `MODEL` i `lib/anthropic.ts`).
- Algoritmens beslut tas av `BESLUT` (`claude-opus-5-6`), ett enda anrop per omgång.
- Följdfrågorna under ett svar skrivs av `SNABB` (`claude-haiku-5-5`), den billigaste modellen,
  i `lib/foljdfragor.ts`. Den får frågan och svaret, aldrig underlaget, och beloppen är utbytta.
- Strukturerad utdata via `messages.parse()` + `zodOutputFormat`, i
  `output_config.format`. Inte det utfasade `output_format`.
- Zod-scheman använder `.nullable()`, aldrig `.optional()` — strikta JSON-scheman
  kräver att varje fält finns i `required`, så "saknas" måste vara `null`.
- Webbsökning: `webbsokning()` i `lib/anthropic.ts`, alltid med `allowed_callers: ['direct']`. Förvalet är att modellen
  söker genom egen kod. Då följer inga källor med, och för många sökningar avbryter allt utan resultat. Turer kan sluta med `pause_turn` — återuppta
  loopen (se `app/api/kapital/brief/route.ts`), annars trunkeras svaret tyst.
- Varje rutt returnerar läsbara svenska felmeddelanden via `errorResponse()`.
  Saknad nyckel ger 503 med instruktion, inte en krasch.

## Datalagret

**Supabase (Postgres), eu-north-1.** Inloggning med mejl och lösenord, några få
konton som inte ser varandras data. En trigger på `auth.users` avvisar varje adress som inte står i
`private.tillatna`. Rätten att nå hubben är skild från kontot och ligger i `private.hubbehorig`;
både rutten och `synka_hubben()` kräver den. Ett nytt konto får den aldrig av sig självt.

- `lib/repo.ts` äger varje anrop mot databasen och all kartläggning mellan
  databasens snake_case och domänmodellens camelCase. Vyer pratar aldrig med
  Supabase direkt — de går via `useStore()`.
- `lib/supabase/` har tre klienter: webbläsare, server och middleware. De delar
  samma publika nyckel; sessionen kommer från kakan.
- Schemat ligger i `supabase/migrations/`. Ändras `lib/types.ts` ska en ny
  migration följa med — enum-värdena finns på båda ställena.
- Filnamnet börjar med samma versionsnummer som i databasens migrationshistorik.
  Körs något mot databasen ska filen med samma nummer in i repot samtidigt.
- Mejladresser står bara i databasen. I en ny databas är listan tom och registreringen
  stängd; skriv aldrig in en riktig adress här.

### Fart

- **Servern läser all data innan sidan ritas** (`lib/forstaData.ts`, anropas i
  layouten) och siffrorna finns i den första HTML:en. Läsningen går som den
  inloggade användaren genom RLS, bara när en hel sida öppnas, och högst 1,5 s;
  därefter läser klienten själv. Proxyn sätter `x-jarvis-anvandare` först när
  sessionen och tvåfaktorn är prövade, och tar alltid bort ett inkommande.
- Därför måste första renderingen bli **lika på servern och i telefonen**: ange
  `timeZone: 'Europe/Stockholm'`, läs aldrig `localStorage` under render. Det
  valda bolaget ligger även i en kaka.
- **Sidorna innehåller ingen data**, så flikarna förhämtas och ligger kvar i
  minnet (`staleTimes`). Läser en sida någon gång data på servern måste det ändras.
- `write()` i `lib/store.tsx` tar en lista med de delar skrivningen ändrar, och
  bara de läses om. Raderar databasen följdrader ska även de nämnas.
- `test/e2e/fart.spec.mjs` vaktar allt ovan.

### Företagsmodulen

`companies`, `deals` och `fixed_costs` (migrationerna `…_foretag.sql` och
`…_flera_bolag.sql`). Distinktionen är hela poängen: en affärs **rörliga**
kostnad försvinner om affären inte blir av, de **fasta** löper ändå.

**Återkommande kostnader är EN rad.** `aterkommer` + `manad` (första) +
`slutar` (sista, valfri). Sidorna utvecklar dem med `kostnaderPerManad()` innan
något räknas; `analytics.ts` ser bara månadsrader. Ett nytt belopp avslutar den
gamla raden och börjar en ny (`bytFran()`), i ett enda anrop, så att redan
betalda månader inte räknas om.

**Flera bolag.** Varje affär och fast kostnad bär `company_id`. Dashboarden
visar ett bolag i taget — det aktiva valet ligger i `localStorage`
(`jarvis.aktivtBolag`) via `useStore().activeCompany`, eftersom det är ett
vyval och inte data. Första bolaget, Optimera Energi, läggs in vid första
inloggningen på samma sätt som övningsbiblioteket. `saveDeal` och
`saveFixedCosts` fyller i det aktiva bolaget när `companyId` är tomt.

**Hubben** är bolagets eget system och äger sina rader (`ursprung = 'crm'`).
`POST /api/crm/synk` hämtar hela svaret (`lib/crm/hubben.ts`) och skriver det med
databasfunktionen `synka_hubben()`, som den inloggade användaren. Reglerna:

- Allt skrivs eller inget. Ett svar som är tomt eller inte går att tolka ändrar
  ingenting. Det som försvunnit ur hubben försvinner här; handskrivet rörs aldrig.
- Appen ändrar aldrig en rad från hubben. Formulär och papperskorgar är låsta.
- Hubben vet kostnaden först när affären är vunnen, och ibland inte ens då. Fråga
  `kostnadOkand()` innan TB visas, annars ser affären ut som ren vinst. En vunnen
  affär utan känd kostnad räknas i omsättningen men inte i TB, TG har bara de kända
  i nämnaren (`vardeMedKostnad()`), och vyn säger hur många som står utanför.
- `deals.kostnad` delar kostnaden i material och arbete och säger om den kommer ur
  leverantörsfakturor eller ur kalkylen. Kundkortet visar det.
- **Hubben nås bara av en session som visat tvåfaktorskoden**; `hamtaHubben()` kräver
  `medKod`. Adressen är fast och inget från klienten skickas vidare dit.
- Högst ett bolag är kopplat (`companies.hubb_synkad_at`). Siffror äldre än en
  timme hämtas om när appen öppnas eller tas fram igen (`lib/store.tsx`).
- Innevarande månads kostnader gäller till och med hämtningsdagen.
- Repot är publikt: hubbens adress, tabeller och siffror skrivs aldrig här.

```
TB (täckningsbidrag) = varde − rorlig_kostnad     ← genererad kolumn i databasen
TG (täckningsgrad)   = TB / varde                 ← odefinierad vid varde = 0
Resultat             = Σ TB (vunna) − Σ fasta kostnader för månaden
```

- `resultatmarginal` heter medvetet **inte** vinstmarginal: modellen känner
  varken avskrivningar, ränta eller skatt.
- `vunnen` och `fakturerad` är båda vunna — skillnaden är om pengarna kommit in.
  Utan den uppdelningen går det inte att skilja en bra månad från en månad där
  allt ligger i kundfordringar.
- **Viktad pipeline hoppar över affärer utan satt sannolikhet** och redovisar
  både belopp och antal som hamnat utanför. En gissad procentsats ser mer
  komplett ut och är mindre sann.
- Säljcykeln är en **median**, aldrig ett medelvärde, och antalet den vilar på
  redovisas.
- Vinstfrekvensen räknas bara på affärer som avgjorts i perioden; öppna affärer
  får aldrig räknas som förluster.
- Ett databasvillkor kopplar `stangd` till `status` — en stängd affär måste ha
  ett datum, en öppen får inte ha ett.

**Varje flik är en egen sida**: `/foretag`, `/foretag/mal`, `/foretag/affarer`,
`/foretag/analys`, `/foretag/kostnader`. `components/foretag/Ram.tsx` ligger i layouten och äger det
gemensamma: bolaget, periodvalet, affärsformuläret. Sidorna läser det med `useForetag()`.

**Mål** (tabellen `mal`, `lib/mal.ts`) är ett ordervärde och en valfri marginal för en
period per bolag. Målen ligger bara i databasen, aldrig i repot.

- **Delade mål:** driver två konton samma bolag står deras bolagsrader i samma grupp i
  `private.delade_bolag`, och triggern `private.synka_mal()` skriver varje ändring av ett mål till den
  andra. Bara målen delas. Gruppen sätts direkt i databasen, aldrig från appen.
- Takten räknas på de tre senaste hela månaderna; den som pågår är aldrig med.
- Framtida fasta kostnader är medianen av samma månader, och sidan säger att det är ett antagande.
- En månad vars fasta kostnader är under hälften av månaden före pekas ut som tveksam.
- Saknas fasta kostnader visas varken resultat eller marginal.

**Kundkortet** är en `Sidopanel`: ett äkta `<dialog>` i full höjd som glider in från
höger. Det ligger i adressen (`?affar=`), så att bakåt stänger det.

**Säljare och innehåll** (`deals.saljare`, `deals.innehall`) kommer bara från hubben, och
innehållet bara för vunna affärer. Regler för `lib/saljanalys.ts`:

- Okänt innehåll är aldrig "utan solpaneler". Det står utanför, och antalet visas.
- Under `MINST_AVGJORDA` avgjorda affärer sägs det att underlaget är för litet.
- Säljare jämförs även inom samma leadkälla. Appen visar var skillnaden sitter, aldrig varför.

**Affärer visar bara det som är vunnet**, per månad. Hubbens leads, offerter och
förluster räknas på Översikt men listas aldrig. Egna rader som inte är vunna ligger
under en egen rubrik, annars går de inte att ändra.

### Banker och konton

`banker` och `konton`. Innehav och kassaflöden pekar på `konto_id`; en överföring även
på `till_konto_id`. Raderas ett konto eller en bank ligger raderna kvar utan konto.

- Kolumnen `account` (kontotyp) gäller bara när `konto_id` saknas. Visa alltid
  kontot med `kontotext()` i `lib/konton.ts`.
- **Cashen räknas ut, den skrivs inte in**: insatt och sålt minus uttaget och det köpen
  kostat (`medCash()`, en gång, i `useStore()`). Ett innehav som bara är inlagt med antal och
  GAV räknas också som köpt för pengar på kontot. Vyer läser `konto.cash`, aldrig `konto.saldo`.
- Har köpen kostat mer än det som satts in är cashen okänd och `konto.saknas` säger hur mycket
  insättningar som fattas. Den visas aldrig som minus.
- `saldo` + `saldo_per` är en frivillig rättning mot banken. Då utgår räkningen från den: rader
  och innehav före är redan med, och samma dag avgör `skapad` mot `saldo_satt` (`efterSaldot()`).
  Den får bara ett nytt värde när någon ändrat beloppet i formuläret.
- Cash ingår i totalen och i exponeringen per slag, bank, konto och valuta, aldrig i
  marknadsvärde, vinst, sektor eller land. Den skickas inte till omvärldsbilden.
- `Kontoval` skapar bank och konto på plats, så att ett halvfyllt formulär överlever.
- **Köp och försäljningar** är rader i `cashflows` (`kop`, `salj`) och skrivs bara av
  `bokfor_handel()`, som ändrar innehavet i samma svep. `angra_handel()` tar tillbaka
  båda. De går inte att redigera, bara att ta bort och göra om.
- **Vinsten på egna pengar** (`avkastning()` i `lib/sparande.ts`) visas bara när raderna
  förklarar det som ägs. Annars visas glappet. En insättning skapas aldrig av appen själv.
- `kapital_historik` får en rad per dag appen är öppen. Det insatta sparas inte där, det
  räknas ur raderna, så att en insättning i efterhand syns bakåt i kurvan.

### Tankeboarden

`tankar` (`/tankar`, `components/Tankar.tsx`) är ägarens idéer: rubrik, anteckning och ett av
tre lägen. Sidan har ingen flik; man når den från Hem och från sidoraden på dator.

- `Snabbtanke` på Hem ska gå att använda med ett fält och ett tryck. Lägg inget krav till där.
- Tankarna är privata och finns bara i databasen, aldrig som exempel i repot eller testerna.

### Jarvis

Chatten (`components/jarvis/`, `/api/jarvis`, tabellen `samtal`) nås från toppraden, sidoraden och Hem.

- **Kronor går aldrig till modellen.** `jarvisunderlag()` ger den andelar, index, procent och antal, och
  beloppen ligger i en egen lista. Modellen skriver `{{bolag.2026-11.ordervarde}}` och `fyllI()` sätter in
  siffran när svaret visas. Den råa texten sparas, så att även historiken är fri från kronor.
- Kunder, säljare, tankar och egna namn på mål och kostnader skickas inte: namnen brukar innehålla belopp.
  `test/jarvis.test.mjs` fäller ett underlag där något av det syns.
- Servern läser datan själv genom RLS. Telefonen skickar frågan, sidan, bolaget och fondernas innehåll i andelar.
- Den kan läsa och svara, aldrig ändra. Får den verktyg som skriver krävs ett ja per ändring.
- **Varje samtal är en tråd** (`samtal.trad`), och en ny dag börjar en ny. Inget tas bort av sig självt.
- **Biblioteket** (`/samtal`, `samtalslista()`) visar alla trådar och frågorna om papper. Sökningen görs i databasen:
  varje ord måste finnas i samma samtal. Namnen på belopp ger aldrig träffar.
- Jarvis får med sig de tre äldre svar som ligger närmast frågan (`samtalsminne()`). Ett svar från en annan dag går
  alltid genom `utanBelopp()`: `{{innehav.3.varde}}` kan vara ett annat innehav i dag.
- **Förslagen under ett svar är två uppsättningar om fyra** (`lib/jarvis/forslag.ts`): följdfrågor på svaret, och fyra
  om något annat. Följdfrågorna skrivs efter att svaret visats och sparats, och strömmas som `forslag`. Går det fel blir
  det inga, och svaret står kvar. De allmänna är fasta och väljs i kod, utifrån `amne` och vad som finns inlagt.
- `<JarvisProvider>` ligger i layouten så att ett svar överlever ett flikbyte. `Ruta` hämtas först när den öppnas.
- `lib/modellstrom.ts` och `useStromsvar()` delas med frågorna om ett papper.

### Säkerhetsregler som inte får brytas

1. **Ingen secret- eller service-nyckel i appen.** Allt går som den inloggade
   användaren, och radnivåsäkerheten avgör vad som får läsas och skrivas. En
   secret-nyckel går förbi hela RLS och har ingen plats här.
2. **Varje ny tabell ska ha `user_id`, RLS påslagen med `force`, och en policy
   mot `auth.uid()`** — i samma migration som tabellen skapas. Den ska också ha
   den restriktiva policyn `<tabell>_tvafaktor` mot `private.tvafaktor_ok()`, se
   `…_skarpt_skydd.sql`. `npm run test:db` fäller en tabell som saknar något av
   det. Anonyma har inga rättigheter alls: läsning och skrivning ska ge `42501`.
3. **Nya rutter under `/api/` som kostar pengar anropar `requireUser()` först.**
   Middleware skyddar redan `/api/` med 401, men ett enda lager mellan ett
   anonymt anrop och en faktura är för tunt.
4. **`getUser()`, aldrig `getSession()`** på serversidan. Den senare läser bara
   kakan, som klienten kan ha hittat på.
5. **Omdirigeringsmål valideras** med `internSokvag()` i `lib/omdirigering.ts`,
   aldrig med en egen koll av de första tecknen. Bara interna sökvägar släpps igenom; en öppen omdirigering där skickar användaren vidare med sessionen
   nyss satt.
6. **CSP:n i `lib/csp.ts` luckras inte upp.** Inga `'unsafe-inline'`-skript och
   inga nya domäner utan att servern verkligen inte kan göra anropet i stället.
   Den kräver att sidorna renderas per förfrågan (`connection()` i layouten).
7. **Tvåfaktor kontrolleras på tre ställen**: proxyn, `requireUser()` och
   databasen. Databasen är den som räknas; de andra två ger rätt sida och rätt fel.
8. **`signOut()` anropas alltid med `scope`.** Utan den loggas alla enheter ut.
9. **Belopp skickas aldrig till modellen.** Omvärldsbilden får andelar, inte kronor.

## Externa datakällor

- **BörsAPI (`borsapi.se`)** — `lib/borsapi.ts`. Bearer-auth, inte query-param.
  Ger fundamenta och händelser: rapportkalender, insynshandel, blankning.
  **Ger inga kurser** — specen saknar prisfält helt. Föreslå den aldrig som
  kurskälla.
  Kvot: kalender, insyn och blankning är gratis; bolagssökning kostar. Därför
  är sökningen debouncad 500 ms och cachad ett dygn.
- **Fonder** — `lib/fonder/`, tre öppna källor utan nyckel:
  - *Finansinspektionen*: svenska fonders samtliga innehav, en zip per kvartal,
    ungefär två månader efter kvartalsslutet. Ingen kurs. Aktiernas land och
    sektor kommer också härifrån.
  - *Danske Invest*: Luxemburgfonder finns inte hos FI. Dagskurs, och fördelning
    per land och sektor för hela fonden, men bara de tio största innehaven.
    **Sektortalen gäller aktiedelen** och måste räknas om med andelen aktier.
  - *Swedbank Robur*: dagskurs.
  FI:s arkiv tar flera sekunder att hämta. Det läses en gång per kvartal, cachas i
  delar (`arkiv.ts`), och telefonen visar sitt senaste svar direkt (`lib/fondsvar.ts`).
  Tolkarna (`tolka.ts`) kastar när formatet inte känns igen. Det en källa inte
  täcker hamnar i "Okänt"; summan är alltid hela portföljen. Bara ISIN och
  söktext skickas till servern, aldrig antal eller belopp.
- En automatisk kurs skriver aldrig över en senare handskriven (`nyaKurser()`).
- **Kurser** — `lib/avanza.ts`, tolkarna i `lib/kurstolk.ts`, rutten `/api/kurser`.
  Danske och Robur läses ur egna listor; alla andra fonder, aktier och ETF:er ur
  Avanzas öppna webbsidor. Det är **inget utlovat API** och kan sluta fungera:
  tolkarna kastar, och den senast sparade kursen ligger kvar med sitt datum.
  Samma ISIN handlas på flera börser, så **valutan måste stämma** med innehavets.
- **Valutakurser** — `valutakurser()`: Riksbanken, och ECB när den nekar (429), som
  hänt i skarpt läge. Fråga den en serie i taget (`iKo` i `lib/avanza.ts`), och låt aldrig ett nej därifrån
  fälla ett jobb. `useStore().valutor` bär källan. `analytics.ts` tar dem som
  argument utan förval, så att ingen vy kan räkna med en gammal konstant.
- **Omvärldsbilden** (`/api/kapital/brief`) tar minuter. Rutten skickar mellanslag
  medan modellen arbetar, så att Safari inte ger upp, och **fel ligger därför i
  kroppen** med status 200. `after()` gör klart och sparar även om klienten
  försvunnit. Varje bild blir en egen rad i `omvarldsbilder`, och nästa får veta vad den
  förra sa. Webbsökning med källor går inte ihop med strukturerad utdata, så arbetet är delat:
  flera sökningar samtidigt (`lib/forskning.ts`), sedan en sammanställning mot ett
  zod-schema. Källnummer som inte finns och datum som varit tas bort av koden.
  Kronan, räntebanan och fondernas egna siffror hämtas först (`marknadsfakta()`, tolkarna
  i `lib/fakta.ts`) och skickas med, så att sökningarna räcker till nyheterna. En källa
  som inte svarar utelämnas. Modellen får veta sitt antal sökningar och skriver aldrig
  om själva sökandet i texten.
- **Marknadslistorna** (`lib/marknad/`, `/api/marknad`) är alla fonder och de största
  aktierna hos Avanza, lästa högst en gång om dagen när appen är öppen. Det finns ingen
  nattlig körning, eftersom appen saknar secret-nyckel. `marknad` har läget nu och
  `marknad_historik` en rad per papper och vecka. Luckor blir det de veckor ingen öppnar
  appen. Inget av det är ägarens data, så det ligger inte i säkerhetskopian.
  - Poängen är plats inom gruppen, 0–100, vägd med `VIKTER`. Saknas en del finns ingen
    poäng. Den räknas i kod, aldrig av modellen.
  - **Köptipsen** (`/api/kapital/tips`) väljs av modellen ur `kortlista()`. Den får andelar,
    aldrig belopp, och ett papper utanför listan kastas. Taken per tips står i `TAK`.
  - **Facit** mäter varje tips i kronor mot en global indexfond, även de som valts bort,
    och poängens femtedelar mot varandra. Ändra aldrig ett tips startkurs i efterhand.
  - Hämtningen från FRED behöver en egen `User-Agent`; Nodes förval får 503.
  - Tidsramen är ett spann i år (`Reglage` i `components/falt.tsx`). Den styr modellens val, inte kortlistan.
  - `RIKSBANK_URL` och `ECB_URL` pekar testerna mot låtsasdatabasen, där Riksbanken alltid nekar.
  - `VISION_URL` pekar testerna mot `test/e2e/vision.mjs`. Svaren cachas i `.next/cache/fetch-cache`: ändras en låtsaskurs ska den
    mappen bort innan testerna körs om.
  - `AVANZA_URL` pekar testerna mot `test/e2e/avanza.mjs`, och `test/e2e/modell.mjs` svarar
    i modellens ställe. Riktiga anrop görs aldrig i ett test.
- **Analysen** (`/kapital/analys`, `lib/analys/`) visar en aktie, fond eller börshandlad fond och
  svarar på frågor om den. `tolka.ts`, `grupp.ts`, `svar.ts` och `underlag.ts` är rena och testade;
  bara `hamta.ts` pratar med källan. En del som inte svarar står i `saknas` och nämns i vyn.
  - Medianen i gruppen räknas ur `marknad`, kräver minst åtta värden och hoppar över negativa P/E.
  - Kurvan jämförs bara med ett index i samma valuta, och bara när båda börjar samtidigt.
  - Flera års räkenskaper finns inte öppet hos källan. Modellen söker upp dem i stället.
  - Frågan (`/api/analys/fraga`) strömmas som en rad JSON i taget och görs klar i `after()`. Lämnas
    sidan läses svaret ur `fragor` med det id telefonen själv valt. Bara andelar skickas med.
  - Svaret ritas med `dela()` i `svar.ts`, aldrig som HTML. Bedömningen är första raden, och en
    rad som inte är Köp, Vänta eller Avstå ger ingen märkning.
  - En fråga och dess följdfrågor delar `fragor.trad` och ligger i samma kort. Tidigare frågor om samma papper
    följer med, de fem senaste, och tråden som följs upp sist (`minnesordning()`). Underlaget ligger först, så att det
    kan läsas ur modellens minne. Lägg aldrig något som ändras per fråga före det.
- **Grafen** (`/kapital/graf/[typ]/[id]`, `components/graf/`) är TradingViews Lightweight Charts, som hämtas först när sidan öppnas.
  Texten och länken till TradingView under grafen är ett licenskrav och får inte tas bort. Deras egen logga stoppas av CSP:n.
  - **Verktygen** ligger i `lib/teknik/verktyg.ts`, en lista där varje verktyg bär namn, fält, linjer och sin räkning. Grafen,
    fönstertestet, Jarvis (`teknikrader()`) och en framtida algoritm läser samma funktioner. Räkna aldrig ett eget RSI någon annanstans.
  - Ett värde får bara bygga på staplar som redan stängt. `test/teknik.test.mjs` fäller ett verktyg som ser framtiden, även nya.
  - Högst tre verktyg på kursen och tre i egna rutor. En fjärde färg klarade inte provet, se `components/graf/farger.ts`.
  - **Fönstertestet** (`soka()` i `lib/teknik/provning.ts`) väljer på de första 65 procenten av tiden och visar resten som prov.
    Visa aldrig bara det bästa urvalet, och säg inget om en regel med färre än tio affärer i provet.
    `swing` är den enda regeln med minne (fall och uppgång sedan senaste affären) och börjar med pappret köpt, så att den jämförs rättvist.
  - **Courtaget** (`lib/teknik/courtage.ts`) är Avanzas fyra klasser med minimibelopp, från december 2026. De gäller bara svenska aktier.
  - Utseende, verktyg och egna streck är vyval och ligger i `localStorage`. De läses först när kurserna kommit.
- **Krypto** (`lib/krypto/`): Binance Vision, öppna dagsfiler i UTC mot USDT. Villkoren tillåter eget bruk och lagring men
  kräver att en modell inte behåller datan. **Kryptokurser skickas därför aldrig till modellen**, inte heller som RSI eller procent.
  Dagens kurs finns inte förrän i morgon. Coinbase, Kraken och CoinGecko har villkor som inte passar och används inte.
- **Sållningen** på Analysera (`Screener`) läser `marknad` med `granser` i `sok()`. Ett papper som saknar siffran faller bort.
- **Handelstestet** (`/kapital/simulering`, `lib/simulering/`) provar en trendregel bakåt till 1999. `regel.ts` är ren
  och testad, bara `hamta.ts` pratar med Tiingo och ECB.
  - **Regeln ändras aldrig efter resultatet.** Slutprovet är åren från 2017, och utslaget på sidan räknas bara på dem.
    En ny regel är ett nytt test med ett nytt slutprov, inte en justering av den här.
  - Beskedet räknas på månadsslutet och affären görs dagen efter. `test/simulering.test.mjs` fäller en regel som ser framtiden.
  - Tiingos villkor gäller eget bruk: bara kontot i `TIINGO_ANVANDARE` når kurserna, och de får aldrig in i repot.
    Gratisplanen tillåter inte att kurser eller resultat sparas, inte ens i en cache. Därför räknas testet om varje gång.
  - En lucka eller ett orimligt hopp i kurserna stoppar testet. Yahoo förbjuder automatisk hämtning och används inte.
  - Appen lägger aldrig en order.
- **Algoritmen** (`/kapital/algoritm`, `lib/algoritm/`) är ett simulerat konto på 2 000 dollar. Modellen föreslår, koden avgör.
  - `konto.ts` är ren bokföring: kurs, avgift, stopp och värde. `granska()` i `beslut.ts` stoppar köp utan tes, skäl, motbevis eller
    källa, och allt över taken. Lägg aldrig en gräns bara i instruktionen till modellen.
  - Ett aktieköp kräver en källa som nämner bolaget (`namnerBolaget()`), prövat i kod på titel, adress och citat. Det är en lägsta
    nivå. En sökning utan en enda källhänvisning räknas som misslyckad, och då går bara börshandlade fonder att köpa. Den första
    omgången (version 1) saknade båda reglerna: nyheterna uteblev och två bolag köptes på en artikel om räntan.
  - Ett köp får öppningen en senare dag än beslutet. Stoppet prövas bara på dagar som är slut. `test/algoritm.test.mjs` räknar dag för
    dag och allt på en gång, och svaren ska bli lika.
  - **Det som hänt skrivs aldrig om.** En trigger låser beslutet och köpet, rättigheterna saknar delete, och kontot går inte att börja om.
    Ändras reglerna eller instruktionen höjs `VERSION`, så att utfallet går att dela upp.
  - Enda undantaget är ett tekniskt fel som upptäcks innan något av omgångens köp fått en kurs. Då får köpen strykas direkt i databasen,
    med skälet i `salj_motiv`, och en ny omgång köras. Omgången står kvar. Gör aldrig det till en knapp i appen, och aldrig efter att
    en kurs är känd: då väljer man bort det som gick dåligt.
  - Nya omgångar körs när appen är öppen (`Algoritmvakt`, `takt`), eftersom det inte finns någon secret-nyckel. Raden i `algoritmkonton`
    är låset. En automatisk omgång som misslyckas provas inte om samma dag, annars kostar ett fel pengar varje gång appen öppnas.
  - **Den billiga modellen läser, den starka beslutar.** Uppskattningsvis två tredjedelar av kostnaden var sökträffar som lästes om och om igen, så sökningarna görs av
    `SNABB` och bara beslutet av `BESLUT`. Bolagen delas på tre sökare, så att alla kandidater granskas. Beslutsfattaren får källans egna ord
    (`kortCitat()`) att pröva sammanfattningarna mot. Taket på antalet källor måste rymma alla sökare: en källa utan nummer räknas som saknad.
  - Vad varje steg kostar räknas i `lib/modellpris.ts` och visas på omgången. Byts en modell ska priset in där, annars stoppar koden.
  - Krypto visas för modellen utan kurs och utan utveckling, se `kontotext()`.
  - **Den breda granskningen** (`bredd.ts`, `breddhamta.ts`, `/api/kapital/algoritm/bredd`, tabellen `algoritmbredd`) går före varje omgång.
    `SNABB` betygsätter upp till 300 aktier i tre varv, och de 24 högsta går vidare till sökningarna.
    - Den är ett eget anrop, eftersom den och omgången inte ryms i en funktion. `korOmgang()` i `kor.ts` kör dem i ordning. Appen minns att
      dagens fråga är ställd först när omgången är beställd, annars tappas dagen om den stängs mitt emellan.
    - Urvalet är storlek, aldrig poäng: annars mäts betygen bara på det som redan såg bra ut. Modellen får inte se poängen den jämförs med.
    - Snittet av varven är betyget. Saknas var femte aktie sparas ingenting. Då väljs aktierna på poäng, och `innehall.bredd` är `null`.
    - Beslutsfattaren får veta att aktierna stod högst, aldrig betyget. Annars upprepar den bara siffran.
    - En rad per dag, inte per aktie. Betyg och utfall skrivs en gång och låses av en trigger. Utfallet för hela dagen skrivs på en gång.
  - **Självrättningen** (`larande.ts`, `skuggor.ts`, sidan hämtar den från `/api/kapital/algoritm/larande`). Köpen är för få för att säga något
    på flera år. Därför får varje aktie i listan ett betyg varje omgång, även de som inte köps, och kod mäter dem mot världsindex efter 7, 28
    och 84 dagar. Betyg och utfall skrivs en gång och låses av en trigger.
    - Omgångar i samma period mäter samma veckor. Bara skilda perioder räknas som försök, aldrig antalet betyg.
    - `aktietaket()` sänker vad en aktie får ta när höga betyg inte går bättre än låga. Det är kod och går inte att prata bort. En aktie som
      modellen själv gett 50 eller mindre köps inte.
    - Ett utfall får bara mätas med `farskaljus()`, aldrig ur en cache, och först när det finns en kurs efter periodens slut.
    - Betyg från en omgång utan nyheter eller bolagssökningar sparas inte: de mäter något annat.
    - `REGLER` i `skuggor.ts` är fem skuggkonton. Fyra väljer bland alla betygsatta: två för modellen, poängen utan AI och slumpen. Det femte
      väljer bland dem som gått vidare och visar om sökningarna är värda sin kostnad. De räknas om från betygen varje gång och kostar inget.
      Ändra aldrig en regel, lägg till en ny med ett nytt id.
    - En avslutad affär stäms av en gång: slog tesen in, eller var det tur? Krypto stäms inte av, eftersom modellen inte får se kursen.
    - `kraven()` är vad som ska stämma innan riktiga pengar är värt att tala om. Sänk dem inte för att de tar tid.
  - Automatiska omgångar körs bara på börsdagar (`borsdag()`).
- Nycklar till externa källor stannar på servern. Bara `NEXT_PUBLIC_*` når
  webbläsaren, och där ligger bara Supabase-URL och den publika nyckeln.

## Import, export och kontroll

- **Databasen svarar med högst 1 000 rader och säger inte till.** Tabeller som kan
  bli stora läses med `alla()` i `lib/repo.ts`, med id sist i sorteringen.
- **Affärsimporten** (`lib/affarsimport.ts`, `lib/tabell.ts`) gissar aldrig tyst: en
  rad med oläsligt belopp, tvetydigt datum eller okänd status hoppas över med
  radnummer och skäl. Alla rader skrivs i ett anrop. Importerade affärer är
  `manuell`, inte `crm`, så de går att ändra i appen.
- **Säkerhetskopian** på Konto innehåller tabellernas rader oförändrade. En ny
  tabell med egen data ska in i `TABELLER` i `lib/repo.ts`.
- **`/api/status`** provar de externa tjänsterna på riktigt och visas på Konto.

## Inmatning och sparande

- Tal som en människa skrivit läses med `tolkaTal()` i `lib/tal.ts`, aldrig
  `parseFloat` eller `Number`. `parseFloat('1 250')` är 1.
- Dagens datum är `today()`, som räknar svensk tid. Aldrig `toISOString()`.
- Skrivningarna i `useStore()` svarar `true`/`false`. Vid `false` behålls det
  användaren skrivit och felet visas där det hände (`SparFel`).
- Läsfel kastas i `lib/repo.ts`. De får aldrig bli en tom lista.
- Radering går via `RaderaKnapp`, som frågar först.
- En avstängd Spara-knapp säger varför (`Hinder`).
- Kvitton har ett enda formulär, `components/ReceiptForm.tsx`, för tolkade,
  handskrivna och sparade. Ett oläsligt datum lämnas tomt, aldrig dagens.
  En rad som en människa öppnat och godkänt har ingen `confidence` längre.

## Innan du säger att något är klart

```bash
npm run typecheck
npm test
npm run test:db    # bygger schemat från noll i en tillfällig Postgres
npm run test:e2e   # mobilvy mot en låtsasdatabas; bygger om .next
npm run build
```

Bygget måste gå igenom **utan miljövariabler** — verifierat 2026-09-20 genom att
bygga med `.env.local` bortflyttad. Supabase-klienterna kastar först när de
anropas, inte vid import, vilket är det som håller regeln sann. Bryts det går
inte en ny deploy upp innan variablerna är på plats.

## Skills i repot

`.claude/skills/` innehåller fyra installerade skills: `konsta-ui` (patchad till
v5/Tailwind v4), `liquid-glass`, `apple-design` (med `references/`) och
`liquidglass-design`. De är referensmaterial, inte kod — rör dem bara när
uppströms uppdaterar dem.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
