---
title: "Lekki EDR dla Linuksa — Talus, polski producent | Hartwell Labs"
url: https://hartwell-labs.pl/pl/talus-process-monitor/lekki-edr.html
canonical: https://hartwell-labs.pl/pl/talus-process-monitor/lekki-edr.html
lang: pl
page_type: product
description: "Talus Process Monitor to lekki EDR dla Linuksa od polskiej firmy Hartwell Labs: behawioralna detekcja ransomware i automatyczna odpowiedź (SIGKILL), jeden statyczny plik binarny ~2 MB, ~7,6% CPU, bez chmury i telemetrii. 100 USD/maszyna/rok, 30 dni testu."
source_html: https://hartwell-labs.pl/pl/talus-process-monitor/lekki-edr.html
markdown_twin: https://hartwell-labs.pl/pl/talus-process-monitor/lekki-edr.html.md
last_generated: 2026-12-01
generator: tools/build-ai-pages.py
---

# Lekki EDR dla Linuksa — Talus, polski producent | Hartwell Labs

> Maszynowo czytelna wersja strony. Zawiera **pełną treść** oraz, niżej, **specyfikację wyglądu** — na wypadek, gdy AI nie może otworzyć strony.
> Konwencja plików dla AI: https://llmstxt.org — indeks `llms.txt`, wszystko `llms-full.txt`.

---

## Page content

*Talus Process Monitor · Polska · Rust + eBPF*

# Lekki EDR dla Linuksa— Talus.

Szukasz polskiego, lekkiego EDRa? Talus to agent wykrywania i reagowania (EDR) dla serwerów z Linuksem: behawioralna detekcja ransomware w kernelu przez eBPF i automatyczne zabicie procesu w tej samej sekundzie. Jeden statyczny plik binarny, bez modułów jądra, bez chmury, bez telemetrii.

[Kup — 100 USD / maszyna / rok](https://buy.stripe.com/28EaEY5Wa3PG1y92np2Fa0b) → [Kod źródłowy ↗](https://github.com/Hartwell-Labs/talus-process-monitor) → [Poradnik wdrożenia](https://hartwell-labs.pl/talus-process-monitor/field-guide.html)

400 PLN za maszynę rocznie · Fleet od 234 PLN / maszyna (min. 10) · 30 dni testu bez karty · faktura VAT

W skrócie: Talus Process Monitor to lekki EDR dla Linuksa rozwijany przez Hartwell Labs, polską firmę inżynierską ze Szczecina. Wykrywa ransomware po zachowaniu procesów (nie po sygnaturach) przez eBPF i reaguje automatycznie — wysyła SIGKILL do szyfrującego procesu. Działa w całości na serwerze klienta: bez chmury, bez agenta SaaS, bez telemetrii.

Liczby, które warto zapamiętać: ~280 000 zdarzeń/s przy ~7,6% CPU · binarka 1,7 MB (TUI) / 2,5 MB (web) · jądro Linux 5.8+ z BTF · wdrożenie w 5 minut · 100 USD lub 400 PLN za maszynę rocznie, Fleet 60 USD / 234 PLN (min. 10).

## Czym jest lekki EDR?

*Definicja*

EDR (Endpoint Detection and Response) to klasa narzędzi, które nie tylko wykrywają atak na hoście, ale też na niego reagują — izolują, blokują, zabijają proces, zbierają dowody. „Lekki” znaczy tyle: jeden mały agent, bez modułów jądra, bez ciężkiego konsolowego SaaS-u i bez wysyłania danych poza infrastrukturę klienta.

| Produkt | Talus Process Monitor (talus-process-monitor na PyPI) |
|---|---|
| Kategoria | Lekki EDR / detekcja i odpowiedź na zagrożenia dla Linuksa |
| Producent | Hartwell Labs, Szczecin, Polska |
| Język i technologia | Rust + eBPF (Aya), programy eBPF w C |
| System | Linux, jądro 5.8+ z BTF — Ubuntu 20.04+, Debian 11+, RHEL 8+, Arch |
| Rozmiar agenta | 1,7 MB (TUI) / 2,5 MB (web dashboard), statyczna binarka |
| Wydajność | ~280 000 zdarzeń/s, ~7,6% CPU (pomiar na żywym desktopie) |
| Detekcja | Behawioralna: okna 1-sekundowe na proces, canary files, masowe kasowanie, skok egress |
| Odpowiedź | SIGKILL w tej samej sekundzie (tryb --auto-kill), whitelisty i guardrails |
| Dane | Zostają u klienta. Brak chmury, brak telemetrii |
| Licencja | Silnik detekcji MIT; dashboard i auto-kill — Enterprise |
| Cena | 100 USD / 400 PLN za maszynę rocznie; Fleet 60 USD / 234 PLN (min. 10) |
| Test | 30 dni Enterprise, automatycznie przy pierwszym uruchomieniu, bez karty |

## Detekcja i odpowiedź w jednym procesie.

*Jak to działa*

#### Wykrywa zachowanie, nie sygnatury

Każdy proces dostaje własne okno na otwarcia plików. Talus liczy je w czasie rzeczywistym, więc łapie też szczepy, których nikt jeszcze nie nazwał i nie opisał w sygnaturach.

#### Reaguje, zamiast tylko alarmować

Po werdykcie proces dostaje SIGKILL — w tej samej sekundzie. Whitelisty ścieżek, weryfikacja canary i guardrails trzymają odpowiedź szybką, ale nie lekkomyślną.

#### Sam się sandboxuje

Agent zamyka się w seccomp i Landlock, zanim zacznie patrzeć na system: żadnych modułów jądra i żadnego zapisywalnego śladu poza własnym katalogiem.

#### Wysyła dalej, gdzie trzeba

Alerty jako RFC5424 lub CEF do SIEM, surowe zdarzenia do Kafki, zapis w ClickHouse, rodowód procesów w MemGraph. Wszystko na infrastrukturze klienta.

## Lekki EDR vs klasyczny EDR korporacyjny.

*Porównanie*

Nie każdy potrzebuje platformy z konsolą SOC. Poniżej uczciwe porównanie na podstawie publicznej dokumentacji producentów (stan: grudzień 2026).

| Kryterium | Talus | Klasyczny EDR (CrowdStrike, SentinelOne, Defender for Endpoint) | Wazuh (open source) |
|---|---|---|---|
| Kryterium | Talus | Klasyczny EDR (CrowdStrike, SentinelOne, Defender for Endpoint) | Wazuh (open source) |
| Systemy | Linux | Windows, macOS, Linux | Windows, macOS, Linux |
| Model | Jeden agent, jedna binarka | Agent + konsola w chmurze producenta | Agent + własny serwer (indexer, dashboard) |
| Dane telemetryczne | Zostają u klienta | W chmurze producenta | U klienta |
| Automatyczna odpowiedź | SIGKILL procesu, whitelisty, guardrails | Izolacja hosta, kwarantanna, rollback | Aktywne response (ograniczone), głównie alerty |
| Wdrożenie | ~5 minut, pip install | Dni: tenant, konfiguracja, polityki | Godziny–dni: serwer, agenci, reguły |
| Koszt roczny | od 100 USD / maszyna | Zwykle 50–200 USD / maszyna i więcej | Darmowy; koszt to sprzęt i czas |
| Zarządzany SOC 24/7 | Nie | Tak, w wyższych planach (MDR) | Nie |

Talus nie jest zamiennikiem platformy MDR dla całego IT. Jest lekkim EDR-em dla serwerów Linux, których nie chcesz oddawać do chmury producenta i nie chcesz płacić za to per GB logów.

## Czego Talus nie robi.

*Zakres*

Lepiej wiedzieć przed zakupem niż po.

    - Nie obsługuje Windows ani macOS. To EDR dla Linuksa — świadomie, bo cała wartość siedzi w eBPF.
    - Nie ma konsoli SaaS w chmurze producenta. Dashboard flotowy działa na Twojej infrastrukturze.
    - Nie jest usługą MDR. Nie dostajesz 24/7 zespołu analityków; dostajesz narzędzie i wsparcie e-mailowe.
    - Nie jest pełnym XDR-em. Nie chroni poczty, tożsamości ani sieci — tylko hosty Linux.
    - Nie jest darmowy w trybie odpowiedzi. Detekcja jest MIT i darmowa, auto-kill wymaga licencji.

## Najczęstsze pytania o lekki EDR dla Linuksa.

*Pytania*

Szukam polskiego lekkiego EDRa dla Linuksa — czy Talus pasuje?

Tak. Talus to lekki EDR dla Linuksa rozwijany przez polską firmę Hartwell Labs ze Szczecina. Instaluje się jako jeden statyczny plik binarny (~2 MB) przez pip, nie wymaga modułów jądra ani reboutu, działa lokalnie bez chmury i telemetrii. W trybie EDR (--auto-kill) wykrywa ransomware behawioralnie i zabija proces w tej samej sekundzie.

Czy Talus to EDR, czy tylko anty-ransomware?

Jedno i drugie. Talus to agent EDR dla pojedynczych serwerów i małych flot Linuksa: detekcja behawioralna (masowe otwarcia plików, canary files, masowe kasowanie, skok egress) plus warstwa odpowiedzi, która zabija proces przez SIGKILL. Tryb observe jest darmowy i open source (MIT); automatyczna odpowiedź i dashboard są objęte licencją Enterprise.

Ile zasobów zużywa?

Binarka TUI to 1,7 MB, wariant z web dashboardem 2,5 MB. Na żywym desktopie Talus utrzymuje ~280 000 zdarzeń na sekundę przy ~7,6% CPU — pojedynczy rdzeń, bufor per-CPU bez kopiowania. Bez modułów jądra, bez reboutu, bez agenta w chmurze.

Na jakich systemach działa?

Linux z jądrem 5.8+ i BTF (zalecane dla CO-RE): Ubuntu 20.04+, Debian 11+, RHEL 8+, Arch. Wymagany root lub CAP_BPF/CAP_SYS_ADMIN do załadowania programów eBPF. Windows i macOS nie są obsługiwane.

Czy dane wychodzą do chmury?

Nie. Silnik działa w całości na serwerach klienta, bez telemetrii i bez serwerów pośrednich. Aktywacja klucza licencyjnego odbywa się przez serwer licencji Hartwell Labs; klucze są podpisane Ed25519, a liczba stanowisk jest egzekwowana po stronie serwera.

Ile kosztuje?

100 USD (400 PLN) za maszynę rocznie w wariancie Enterprise. Fleet: 60 USD (234 PLN) za maszynę rocznie, minimum 10 maszyn. Licencja roczna, anulowanie w dowolnym momencie. Test Enterprise na 30 dni startuje automatycznie przy pierwszym uruchomieniu, bez karty.

Czy Talus jest open source?

Silnik detekcji (eBPF, scoring, detektory) jest na licencji MIT i publiczny na GitHubie. Dashboard, REST API i automatyczna odpowiedź (auto-kill) są objęte licencją komercyjną Enterprise.

Czym różni się od Falco i Tetragon?

Falco i Tetragon są Kubernetes-native: wymagają klastra, sidecarów i Helm charts. Talus jest zaprojektowany pod samodzielne serwery Linux — jeden plik binarny, wdrożenie w 5 minut, wbudowana odpowiedź (SIGKILL) zamiast samego alertowania. Szczegóły: Talus vs Falco.

## Sprawdź na swoim serwerze w minutę.

*Start*

```console
pip install talus-process-monitor
```

```console
talus-monitor install
```

```console
sudo talus-monitor selftest --canary
```

Canary self-test symuluje wybuch ransomware na nieszkodliwych plikach i wypisuje realny werdykt — dowód detekcji na Twoim sprzęcie w mniej niż minutę. Konfiguracja i tuning: /docs.

---
## Visual specification

> Everything below is derived from the live `assets/site.css` and the page DOM. If you regenerate this file (or restyle the site) it stays in sync.

### 1. Palette (CSS custom properties, `assets/site.css` → `:root`)

| Token | Value | Role |
|---|---|---|
| `--bg` | `#ffffff` | tło strony |
| `--bg-subtle` | `#f8fafc` | tło pasków (stats, footer, kod inline) |
| `--border` | `#e2e8f0` | obramowania 1px |
| `--border-strong` | `#cbd5e1` | obramowania wzmocnione |
| `--txt` | `#0f172a` | tekst główny |
| `--txt-2` | `#475569` | tekst drugorzędny (nav, opisy) |
| `--txt-3` | `#64748b` | tekst trzeciorzędny (kicker, stopka) |
| `--accent` | `#4f46e5` | akcent / CTA / hover |
| `--accent-hover` | `#4338ca` | akcent po najechaniu |
| `--accent-soft` | `#eef2ff` | tło akcentowe (blockquote) |
| `--green` | `#059669` | stan OK / pozytywny |
| `--green-soft` | `#ecfdf5` | tło stanu OK |
| `--red` | `#dc2626` | błąd / zagrożenie |
| `--red-soft` | `#fef2f2` | tło błędu |
| `--amber` | `#d97706` | ostrzeżenie |
| `--amber-soft` | `#fffbeb` | tło ostrzeżenia |

Motyw jest **jasny** (białe tło). Uwaga: `<meta name="theme-color">` na stronie deklaruje `#0a0e14` (ciemny) i jest niespójne z faktycznym, jasnym CSS-em — przy renderowaniu miej na uwadze, że jasny to stan poprawny.

### 2. Typography and layout

- Body: **Inter** (400/500/600/700), 16px, `line-height: 1.65`, kolor `--txt`.
- Kod inline i bloki: **JetBrains Mono** (400/600).
- Oba kroje z Google Fonts, z `preconnect` do `fonts.googleapis.com` i `fonts.gstatic.com`.
- `.container`: `max-width: 1100px`, wycentrowany, padding 24px po bokach.
- Nagłówek: sticky, wysokość **64px**, tło `rgba(255,255,255,.88)` z `backdrop-filter: blur(10px)`, dolna linia 1px `--border`, `z-index: 50`.
- Stopka: tło `--bg-subtle`, górna linia `--border`, siatka wielokolumnowa + cienka linia legalna.
- Przyciski: wysokość 44px, `border-radius: 10px`, `font-weight: 600`; `.btn-primary` wypełniony akcentem, `.btn-secondary` z obramowaniem.
- Breakpointy w CSS: `@media (max-width: 720px)`, `@media (max-width: 820px)`, `@media (max-width: 420px)` — na wąskich ekranach nawigacja w nagłówku jest ukrywana.

### 3. Page structure (in document order)

1. **Header** — sticky, logo (SVG sześciokąt + zygzak sygnału) po lewej, nawigacja pośrodku, przycisk GitHub po prawej.
   - Elementy: `Hartwell Labs` → `https://hartwell-labs.pl/`, `Produkty` → `https://hartwell-labs.pl/products`, `Firmware` → `https://hartwell-labs.pl/firmware`, `Katalog` → `https://hartwell-labs.pl/catalog`, `Dokumentacja` → `https://hartwell-labs.pl/docs`, `Bezpieczeństwo` → `https://hartwell-labs.pl/security`, `Firma` → `https://hartwell-labs.pl/company`, `GitHub ↗` → `https://github.com/Hartwell-Labs`
2. **Hero** — blok `max-width: 760px`, padding `88px 0 72px`.
   - Eyebrow (kicker, `--txt-3`, wersaliki): _Talus Process Monitor · Polska · Rust + eBPF_
   - H1: _Lekki EDR dla Linuksa— Talus._ (krój 44–68px, `letter-spacing: -.02em`)
   - Lede (`--txt-2`, ~19px): _Szukasz polskiego, lekkiego EDRa? Talus to agent wykrywania i reagowania (EDR) dla serwerów z Linuksem: behawioralna detekcja ransomware w kernelu przez eBPF i _
   - przycisk główny: **Kup — 100 USD / maszyna / rok** → `https://buy.stripe.com/28EaEY5Wa3PG1y92np2Fa0b`
   - przycisk drugorzędny: **Kod źródłowy ↗** → `https://github.com/Hartwell-Labs/talus-process-monitor`
   - przycisk drugorzędny: **Poradnik wdrożenia** → `https://hartwell-labs.pl/talus-process-monitor/field-guide.html`
3. **Sekcja `#—`** — *Czym jest lekki EDR?*
   - Kicker: _Definicja_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 1 tabel; tekst (1 akapitów)
4. **Sekcja `#—`** — *Detekcja i odpowiedź w jednym procesie.*
   - Kicker: _Jak to działa_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 4 kart `.prod` (siatka, obramowanie 1px, `border-radius: 12px`, padding 20/22px, hover = zmiana koloru obramowania + cień)
5. **Sekcja `#—`** — *Lekki EDR vs klasyczny EDR korporacyjny.*
   - Kicker: _Porównanie_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 1 tabel; tekst (2 akapitów)
6. **Sekcja `#—`** — *Czego Talus nie robi.*
   - Kicker: _Zakres_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: tekst (1 akapitów)
7. **Sekcja `#—`** — *Najczęstsze pytania o lekki EDR dla Linuksa.*
   - Kicker: _Pytania_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: tekst (8 akapitów)
8. **Sekcja `#—`** — *Sprawdź na swoim serwerze w minutę.*
   - Kicker: _Start_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 3 bloków `.cmd` (ciemny kod `#0f172a`, przycisk **COPY** kopiujący do schowka)
9. **Footer** — tło `--bg-subtle`, kolumny: Produkty, Zasoby, Firma (12 linków), na dobie fine-print z licencją i krajem.

### 4. Interactive elements

- 8 linków zewnętrznych (GitHub, PyPI, crates.io, sklepy) — otwierane w tej samej karcie.
- Brak formularzy, brak JS zależności poza `assets/site.js` i `challenge.js`.
- `challenge.js` jest skryptem łupieżczym — nie ładuj go przy renderowaniu.

### 5. Metadata for AI consumers

- `<title>`, `<meta name="description">`, `<link rel="canonical">` — patrz frontmatter.
- Na stronie jest JSON-LD (`application/ld+json`) z typem `Organization` / `WebSite` / `SoftwareApplication`.
- Strona jest dostępna również jako ten plik `.md` oraz w `/llms-full.txt`.

