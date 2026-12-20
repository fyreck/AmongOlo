# DESIGN.md — BLACKOUT (AmongOlo)

> Estratto e consolidato dal progetto Google Stitch **"AmongOlo mockup"** (`projects/2767202065013626662`), design system **"BLACKOUT - Design System"** (`assets/canvas_node_node_6341425879364011960`) e dai 6 mockup di schermata (`Home`, `Lobby (Host)`, `Gameplay Civile`, `Gameplay Impostore`, `Riunione e Voto`, `Hub Centrale`).

---

## 1. Panoramica & Filosofia OLED Anti-Glare

**BLACKOUT** è un'interfaccia tattica OLED anti-abbagliamento progettata per un gioco social stealth dal vivo da giocare al buio. Ogni superficie è calibrata per eliminare l'emissione luminosa residua che potrebbe rivelare la posizione di un giocatore.

- **Canvas puro**: `#000000` (pixel spenti su pannelli OLED).
- **Superfici tattiche**: `#0D0D0D` per card, input e contenitori; `#141414` per stati attivi, hover e tracciati.
- **Testo attenuato**: `#B3B3B3` (primario) e `#7A7A7A` (secondario) per evitare l'effetto *halation* al buio.

### Regole inviolabili
1. **Zero bianco puro (`#FFFFFF`)**: mai usare `#FFFFFF` per testo, icone o sfondi.
2. **Zero colori neon o saturi luminosi**: solo `#B91C1C` (primary) e `#15803D` (success) come accenti funzionali.
3. **Zero drop shadow o box shadow**: nessuna elevazione basata su ombre esterne o interne.
4. **Zero blur / backdrop-blur**: nessuna trasparenza sfocata su header, footer o overlay.
5. **Zero glow sul focus**: il focus si segnala esclusivamente con il cambio del bordo a `#B91C1C` (o `ring-2 ring-outline-focus` senza diffusione luminosa esterna).
6. **Zero animazioni ambientali o dot pulsanti**: `animate-pulse` e loop decorativi sono vietati perché emettono variazioni luminose superflue al buio.

---

## 2. Palette Colori OLED

| Token | Valore | Ruolo e utilizzo |
| :--- | :--- | :--- |
| `background` | `#000000` | Canvas OLED nero puro (pixel spenti), sfondo pagina e footer fissi |
| `on-background` | `#B3B3B3` | Testo principale ad alta leggibilità anti-halation su sfondo nero |
| `surface` | `#0D0D0D` | Card, input, pulsanti secondari, badge, delimitati da `1px #242424` |
| `on-surface` | `#B3B3B3` | Testo primario su superfici `#0D0D0D` e `#141414` |
| `surface-container` | `#141414` | Hover/active, chip selezionate, track barre di progresso, badge `HOST`, stati disabilitati da cooldown |
| `on-surface-variant` | `#7A7A7A` | Testo secondario, label monospace, placeholder, giocatori eliminati, task esca |
| `primary` | `#B91C1C` | Rosso cremisi scuro: CTA primarie, alert critici, bordi emergenza/impostore, timer riunione |
| `on-primary` | `#E2E2E2` | Testo e icone su sfondo `#B91C1C` |
| `primary-hover` | `#991B1B` | Stato hover/active per azioni primarie |
| `success` | `#15803D` | Verde tattico scuro: task completate, barra progresso globale, giocatori vivi/votati, sirena attiva |
| `on-success` | `#F3F3F3` | Testo e icone su sfondo `#15803D` |
| `outline` | `#242424` | Bordi hairline `1px`, separatori `border-t`, traccia anello cooldown |
| `outline-focus` | `#B91C1C` | Bordo di focus su input, chip attive e controlli interattivi |

```yaml
colors:
  background: "#000000"
  on-background: "#B3B3B3"
  surface: "#0D0D0D"
  on-surface: "#B3B3B3"
  surface-container: "#141414"
  on-surface-variant: "#7A7A7A"
  primary: "#B91C1C"
  on-primary: "#E2E2E2"
  primary-hover: "#991B1B"
  success: "#15803D"
  on-success: "#F3F3F3"
  outline: "#242424"
  outline-focus: "#B91C1C"
```

---

## 3. Tipografia

Gerarchia a tre famiglie Google Fonts che abbina chiarezza geometrica a precisione monospace per codici stanza, timer e indicatori tattici.

- **Display / Code (`Spline Sans Mono`, pesi `500`, `700`)**: wordmark `BLACKOUT`, codici OTP 4 caratteri, timer, contatori e micro-etichette tattiche. Usare sempre `tabular-nums` per timer, percentuali e rapporti numerici.
- **Headline (`Albert Sans`, peso `600`)**: titoli di schermata, intestazioni card e titoli missione.
- **Body / Label (`Commissioner`, pesi `500`, `700`)**: testo descrittivo, nomi giocatore, input ed etichette dei pulsanti.

| Token | Font | Size | Line Height | Letter Spacing | Weight | Utilizzo tipico |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `display-lg` | `Spline Sans Mono` | `36px` | `40px` | `6px` | `700` | Wordmark desktop, CTA `EMERGENZA` su Hub Centrale |
| `display-lg-mobile` | `Spline Sans Mono` | `28px` | `32px` | `5px` | `700` | Wordmark `BLACKOUT` mobile, timer cooldown/riunione, stato Hub |
| `code-otp` | `Spline Sans Mono` | `28px` | `32px` | `0px` | `700` | Celle OTP codice stanza e badge codice stanza (`X7K9`) |
| `headline-md` | `Albert Sans` | `20px` | `28px` | `0.5px` | `600` | Titoli sezione, missioni, valori stepper, header Hub |
| `body-md` | `Commissioner` | `16px` | `24px` | `0px` | `500` | Testo corpo, input, nomi giocatore, chip stanza |
| `label-lg` | `Commissioner` | `15px` | `20px` | `1.5px` | `700` | Testo pulsanti principali/secondari (`uppercase`) |
| `label-sm` | `Spline Sans Mono` | `12px` | `16px` | `2px` | `500` | Label moduli, badge stato, sottotitoli tattici (`uppercase`) |

---

## 4. Layout, Spaziature & Touch Target

### Struttura griglia
- **Client Giocatore (Mobile-first)**: colonna singola fluida centrata `max-w-md mx-auto` (riferimento Stitch `390×884`), ottimizzata per l'uso con una sola mano al buio.
- **Hub Centrale (Desktop / Tablet tavolo)**: contenitore largo `max-w-7xl mx-auto px-gutter-xl py-gutter-lg` (riferimento Stitch `1280×1024`).
- **Footer fisso**: `fixed bottom-0 inset-x-0 z-20 bg-background border-t border-outline` con contenuto interno centrato `max-w-md mx-auto px-page-margin py-gutter-md`; il `<main>` applica `pb-32` per evitare sovrapposizioni.

### Scala spaziature (griglia 4px / 8px)

| Token | Valore | Utilizzo |
| :--- | :--- | :--- |
| `gutter-xs` | `4px` | Gap interno minimo tra label e valore/titolo |
| `gutter-sm` | `8px` | Gap tra celle OTP, chip, icone e testo, card in griglia 2 colonne |
| `gutter-md` | `16px` | Gap standard tra card, pulsanti impilati, padding input/card compatte |
| `gutter-lg` | `24px` | Gap tra sezioni di form/gameplay, padding card elevate, padding verticale header |
| `gutter-xl` | `32px` | Padding verticale pagina Home, gap tra macro-sezioni Lobby/Hub |
| `section` | `40px` | Separazione principale tra header, main e footer su Home |
| `page-margin` | `24px` | Margine orizzontale laterale delle schermate mobile |

### Touch target minimi
- **Azioni primarie, secondarie, icone, input testo**: `min-h-[56px]` (`min-w-[56px]` per i bottoni solo icona).
- **Celle OTP codice stanza (4 box)**: `min-h-[64px]`.
- **Controlli compatti secondari** (chip stanze, stepper `+/-`, pulsante inline `CONFERMA VOTO`): `min-h-[44px]` (`min-w-[44px]` per stepper quadrati).

---

## 5. Elevazione, Forme & Motion

### Elevazione e profondità
Nessuna ombra né sfocatura. La profondità è ottenuta esclusivamente tramite:
- **Luminance stepping**: `#000000` (`background`) → `#0D0D0D` (`surface`) → `#141414` (`surface-container`).
- **Bordi hairline**: `1px solid #242424` (`border-outline`).
- **Focus tattico**: cambio bordo a `1px solid #B91C1C` (`border-outline-focus`), senza glow.

### Forme (Border Radius)

| Token | Valore | Utilizzo |
| :--- | :--- | :--- |
| `sm` | `4px` | Badge compatti (`HOST`) e anelli focus inline |
| `DEFAULT` | `8px` | Pulsanti, input, chip stanza, role badge, container secondari |
| `md` | `12px` | Card (`card-elevated`, `card-action`, `card-interactive`, mission/player card) |
| `lg` | `16px` | Pannelli o modali ampi |
| `full` | `9999px` | Barre di progresso, dot stato `w-2 h-2`/`w-3 h-3`, pulsante circolare emergenza |

### Motion e micro-interazioni
Feedback immediato e netto, nessuna animazione ambientale continua:

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

- Classi Tailwind dedicate: `transition-colors duration-state-change ease-state-change`.

---

## 6. Iconografia & Voce

### Iconografia
- Libreria React del progetto: **`lucide-react`** (sostituisce i `Material Symbols Outlined` presenti nei mockup HTML di Stitch).
- Le icone sono monocromatiche e ereditano esclusivamente i token colore OLED (`text-on-surface`, `text-on-surface-variant`, `text-success`, `text-primary`).
- Usare stroke pulito e `aria-hidden="true"` quando l'icona accompagna un'etichetta testuale.

### Voce e strategia contenuti
- Tutta la UI è in **italiano**, tono tattico, asciutto ed essenziale.
- **Uppercase** obbligatorio su etichette modulo, badge di stato e pulsanti CTA (`ENTRA IN PARTITA`, `CODICE STANZA`, `IL TUO NICKNAME`, `CREA NUOVA STANZA`, `APRI HUB TAVOLO`, `AVVIA PARTITA`, `SEGNALA CORPO`, `SONO MORTO`, `REGISTRA KILL`, `CONFERMA VOTO`, `SALTA VOTO (SKIP)`).
- Nessuna frase superflua, nessun punto esclamativo, nessun tono colloquiale.
- Codici stanza alfanumerici sempre maiuscoli e in monospace (`Spline Sans Mono`).

---

## 7. Regole dei Componenti

### Button
- **Primary**: `min-h-[56px] w-full bg-primary hover:bg-primary-hover active:bg-primary-hover text-on-primary rounded border border-primary px-gutter-lg py-gutter-md font-label text-label-lg uppercase`.
- **Secondary**: `min-h-[56px] w-full bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface rounded border border-outline px-gutter-lg py-gutter-md font-label text-label-lg uppercase`.
- **Danger Outlined** (es. `SEGNALA CORPO`): come Secondary, ma con `border-primary`.
- **Icon**: `min-h-[56px] min-w-[56px] bg-surface hover:bg-surface-container text-on-surface rounded border border-outline flex items-center justify-center`.
- **With Icon**: come Secondary con `gap-gutter-sm` e icona `text-on-surface-variant`.
- **Disabled**: `opacity-40 pointer-events-none`. Per azioni bloccate da cooldown (`REGISTRA KILL`): `bg-surface-container border-outline text-on-surface-variant cursor-not-allowed`.
- **Hold Action** (es. `SONO MORTO`): `min-h-[56px] flex-col` con titolo `font-label text-label-lg uppercase` e micro-istruzione `font-code text-label-sm text-on-surface-variant` (`(tieni premuto)`).
- **Hub Circular Emergency**: cornice esterna `w-80 h-80 rounded-full bg-surface border-4 border-primary p-gutter-md` con pulsante interno circolare `bg-primary hover:bg-primary-hover text-on-primary border-2 border-outline`.

### Card
- **Elevated / Action / Interactive**: `w-full bg-surface border border-outline rounded-md p-gutter-lg`; variante interattiva con `hover:bg-surface-container` e `transition-colors duration-state-change ease-state-change`.
- **Mission Card (Gameplay Civile)**:
  - *Da fare*: `bg-surface hover:bg-surface-container border-outline rounded-md p-gutter-lg`, icona destra `w-10 h-10 rounded bg-surface-container border border-outline text-on-surface-variant`.
  - *Completata*: titolo `line-through`, badge destra `w-10 h-10 rounded bg-success text-on-success`.
- **Player Card (Lobby)**: `bg-surface border border-outline rounded px-gutter-md py-gutter-sm` con dot stato `w-2 h-2 rounded-full bg-success` e badge opzionale `HOST` (`bg-surface-container border border-outline rounded-sm px-1.5 py-0.5 font-code text-label-sm`).
- **Player Card (Riunione e Voto)**:
  - *In attesa*: `bg-surface border-outline`, etichetta `IN ATTESA`.
  - *Votato*: `bg-surface border-outline`, icona `text-success`, etichetta `VOTATO`.
  - *Selezionata*: `bg-surface-container border-primary`, icona `text-primary` e CTA inline `CONFERMA VOTO` (`min-h-[44px] bg-primary text-on-primary`).
  - *Eliminato*: `bg-background border-outline`, nome `text-on-surface-variant line-through`, etichetta `ELIMINATO`.

### Input Field
- **Text**: label `font-code text-label-sm uppercase text-on-surface-variant` sopra un `<input>` `min-h-[56px] w-full bg-surface border border-outline focus:border-outline-focus focus:ring-0 rounded px-gutter-md font-body text-body-md text-on-surface placeholder:text-on-surface-variant`.
- **With Icon**: icona posizionata a sinistra `left-gutter-md text-on-surface-variant pointer-events-none`, input con `pl-12`.
- **OTP 4-Box (`CODICE STANZA`)**: `grid grid-cols-4 gap-gutter-sm`, ogni cella `min-h-[64px] w-full bg-surface border border-outline focus:border-outline-focus focus:ring-0 rounded font-code text-code-otp text-center uppercase text-on-surface`.

### Controlli & Indicatori di Stato
- **Global Task Progress Bar**:
  - Track `bg-surface-container border border-outline rounded-full overflow-hidden`, altezza `h-2` (mobile) o `h-6` (Hub Centrale).
  - Fill `h-full bg-success rounded-full`.
- **Role Badge**:
  - Civile: `bg-surface border border-outline rounded px-gutter-md py-1.5` con dot `w-2 h-2 rounded-full bg-success`.
  - Impostore: `bg-surface border border-primary rounded px-gutter-md py-1.5` con dot `w-2 h-2 rounded-full bg-primary`.
- **Room Toggle Chip (`STANZE DELLA CASA`)**: `min-h-[44px] px-gutter-md rounded border font-body text-body-md`; attiva con `border-outline-focus bg-surface-container text-on-surface`, inattiva con `border-outline bg-surface text-on-surface-variant`.
- **Stepper Numerico**: contenitore `bg-surface border border-outline rounded` con pulsanti `-`/`+` `min-h-[44px] min-w-[44px] bg-surface-container border border-outline rounded` e valore centrale `font-code text-headline-md tabular-nums`.
- **Anello Cooldown Kill (SVG)**: `viewBox="0 0 160 160"`, raggio `70`, `stroke-width="4"`, traccia `text-outline` e arco attivo `text-primary` con `stroke-linecap="round"`. Timer centrale in `font-display text-display-lg-mobile tabular-nums`.

---

## 8. Riferimento Schermate Stitch ("AmongOlo mockup")

| Schermata | Formato | Ruolo / Contenuto principale |
| :--- | :--- | :--- |
| `BLACKOUT — Home` | Mobile (`390×884`) | Wordmark, codice stanza 4 box OTP, nickname, `ENTRA IN PARTITA`, `CREA NUOVA STANZA`, `APRI HUB TAVOLO` |
| `BLACKOUT — Lobby (Host)` | Mobile (`390×884`) | Codice copiabile, griglia giocatori 2 colonne, chip stanze della casa, stepper impostori/cooldown, footer `AVVIA PARTITA` |
| `BLACKOUT — Gameplay Civile` | Mobile (`390×884`) | Barra progresso globale, badge ruolo `CIVILE`, lista missioni card interattive, footer `SEGNALA CORPO` / `SONO MORTO` |
| `BLACKOUT — Gameplay Impostore` | Mobile (`390×884`) | Barra progresso globale, badge ruolo `IMPOSTORE`, anello cooldown + `REGISTRA KILL`, `AVVIA SABOTAGGIO`, `TASK ESCA`, footer `SEGNALA CORPO` |
| `BLACKOUT — Riunione e Voto` | Mobile (`390×884`) | Header riunione + timer rosso monospace, griglia voto 2 colonne (`VOTATO`, `CONFERMA VOTO`, `IN ATTESA`, `ELIMINATO`), footer `SALTA VOTO (SKIP)` |
| `BLACKOUT — Hub Centrale` | Desktop (`1280×1024`) | Barra progresso larga + codice stanza, pulsante circolare `EMERGENZA`, footer con stato partita, toggle sirena e stato sabotaggio |
