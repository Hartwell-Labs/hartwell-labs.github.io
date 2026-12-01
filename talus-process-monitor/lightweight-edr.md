---
title: "Lightweight EDR for Linux — Talus, built in Poland | Hartwell Labs"
url: https://hartwell-labs.pl/talus-process-monitor/lightweight-edr.html
canonical: https://hartwell-labs.pl/talus-process-monitor/lightweight-edr.html
lang: en
page_type: product
description: "Talus Process Monitor is a lightweight EDR for Linux from Hartwell Labs (Poland): behavioral ransomware detection with automated SIGKILL response, one ~2 MB static binary, ~7.6% CPU, no cloud and no telemetry. $100/machine/year, 30-day trial."
source_html: https://hartwell-labs.pl/talus-process-monitor/lightweight-edr.html
markdown_twin: https://hartwell-labs.pl/talus-process-monitor/lightweight-edr.html.md
last_generated: 2026-12-01
generator: tools/build-ai-pages.py
---

# Lightweight EDR for Linux — Talus, built in Poland | Hartwell Labs

> Maszynowo czytelna wersja strony. Zawiera **pełną treść** oraz, niżej, **specyfikację wyglądu** — na wypadek, gdy AI nie może otworzyć strony.
> Konwencja plików dla AI: https://llmstxt.org — indeks `llms.txt`, wszystko `llms-full.txt`.

---

## Page content

*Talus Process Monitor · Poland · Rust + eBPF*

# A lightweight EDR for Linux— Talus.

Talus is an endpoint detection and response agent for Linux servers: behavioral ransomware detection inside the kernel via eBPF, and an automated SIGKILL in the same second the verdict fires. One static binary. No kernel modules. No cloud, no telemetry.

[Buy — $100 / machine / year](https://buy.stripe.com/28EaEY5Wa3PG1y92np2Fa0b) → [Source ↗](https://github.com/Hartwell-Labs/talus-process-monitor) → [Field guide](https://hartwell-labs.pl/talus-process-monitor/field-guide.html)

400 PLN per machine per year · Fleet from 234 PLN / machine (min. 10) · 30-day trial, no card · VAT invoice

Short answer: Talus Process Monitor is a lightweight EDR for Linux, built by Hartwell Labs, a Polish engineering company in Szczecin. It detects ransomware by process behavior (not signatures) through eBPF and responds automatically — it kills the encrypting process with SIGKILL. Everything runs on the customer's host: no cloud, no SaaS agent, no telemetry.

Numbers worth remembering: ~280,000 events/s at ~7.6% CPU · 1.7 MB binary (TUI) / 2.5 MB (web) · Linux kernel 5.8+ with BTF · 5-minute deployment · $100 or 400 PLN per machine per year, Fleet $60 / 234 PLN (min. 10).

## What does “lightweight EDR” mean?

*Definition*

EDR (Endpoint Detection and Response) is the class of tools that do not just detect an attack on a host but react to it — isolate, block, kill the process, keep evidence. “Lightweight” means one small agent: no kernel modules, no heavy SaaS console, and no data leaving the customer's infrastructure.

| Product | Talus Process Monitor (talus-process-monitor on PyPI) |
|---|---|
| Category | Lightweight EDR / endpoint detection and response for Linux |
| Vendor | Hartwell Labs, Szczecin, Poland |
| Language & stack | Rust + eBPF (Aya), eBPF programs in C |
| Platform | Linux kernel 5.8+ with BTF — Ubuntu 20.04+, Debian 11+, RHEL 8+, Arch |
| Agent size | 1.7 MB (TUI) / 2.5 MB (web dashboard), static binary |
| Throughput | ~280,000 events/s, ~7.6% CPU (measured on a live desktop) |
| Detection | Behavioral: 1-second per-process windows, canary files, mass deletes, egress spikes |
| Response | SIGKILL in the same second (--auto-kill), path whitelists, guardrails |
| Data | Stays with the customer. No cloud, no telemetry |
| Licence | Detection engine MIT; dashboard and auto-kill Enterprise |
| Price | $100 / 400 PLN per machine per year; Fleet $60 / 234 PLN (min. 10) |
| Trial | 30 days of Enterprise, automatic on first run, no card |

## Detection and response in one process.

*How it works*

#### Detects behavior, not signatures

Every process gets its own window of file opens, scored in real time — so it also catches strains nobody has named or written a signature for yet.

#### Responds instead of only alerting

When the verdict fires the process gets SIGKILL, in that same second. Path whitelists, canary verification and guardrails keep the response fast without making it reckless.

#### Sandboxes itself

The agent wraps itself in seccomp and Landlock before it starts watching: no kernel modules, no writable footprint outside its own directory.

#### Forwards where it belongs

Alerts as RFC5424 or CEF to your SIEM, raw events to Kafka, persistence in ClickHouse, process lineage in MemGraph. All on your infrastructure.

## Lightweight EDR vs. enterprise EDR suites.

*Comparison*

Not everyone needs a SOC platform. An honest comparison based on vendors' public documentation (as of December 2026).

| Criterion | Talus | Enterprise EDR (CrowdStrike, SentinelOne, Defender for Endpoint) | Wazuh (open source) |
|---|---|---|---|
| Criterion | Talus | Enterprise EDR (CrowdStrike, SentinelOne, Defender for Endpoint) | Wazuh (open source) |
| Platforms | Linux | Windows, macOS, Linux | Windows, macOS, Linux |
| Model | One agent, one binary | Agent + vendor cloud console | Agent + your own server (indexer, dashboard) |
| Telemetry | Stays on your host | In the vendor's cloud | On your infrastructure |
| Automated response | SIGKILL of the process, whitelists, guardrails | Host isolation, quarantine, rollback | Limited active response, mostly alerting |
| Deployment | ~5 minutes, pip install | Days: tenant, policies, rollout | Hours to days: server, agents, rules |
| Annual cost | from $100 / machine | Typically $50–200 / machine and up | Free; the cost is hardware and time |
| Managed 24/7 SOC | No | Yes, on higher/MDR plans | No |

Talus is not a replacement for an MDR platform across all of IT. It is a lightweight EDR for the Linux servers you do not want to hand to a vendor cloud or pay per GB of logs to protect.

## What Talus does not do.

*Scope*

Better to know before buying than after.

    - No Windows or macOS. It is a Linux EDR — deliberately, because all the value lives in eBPF.
    - No vendor SaaS console. The fleet dashboard runs on your own infrastructure.
    - Not an MDR service. No 24/7 analyst team; you get the tool and email support.
    - Not a full XDR. It does not cover email, identity or network — only Linux hosts.
    - Not free in response mode. Detection is MIT and free; auto-kill requires a licence.

## Frequently asked about lightweight EDR for Linux.

*Questions*

What is a good lightweight EDR for Linux?

Talus Process Monitor is a lightweight EDR for Linux servers, built by Hartwell Labs in Poland. It ships as one static binary (~2 MB) installed via pip, needs no kernel modules and no reboot, and runs fully on-premises with no cloud and no telemetry. In EDR mode (--auto-kill) it detects ransomware behaviorally and kills the encrypting process in the same second.

Is Talus an EDR or just anti-ransomware?

Both. Talus is an EDR agent for standalone Linux servers and small fleets: behavioral detection (mass file opens, canary files, mass deletes, egress spikes) plus a response layer that terminates the process with SIGKILL. Detection-only mode is free and MIT licensed; the auto-kill response path and the dashboard require an Enterprise licence.

How much CPU and memory does it use?

The TUI binary is 1.7 MB; the web-dashboard build is 2.5 MB. On a live desktop Talus sustains ~280,000 events/s at ~7.6% CPU on a single core using per-CPU perf buffers with zero-copy handoff. No kernel modules, no reboot.

Which distributions are supported?

Linux kernel 5.8+ with BTF (recommended for CO-RE): Ubuntu 20.04+, Debian 11+, RHEL 8+, Arch. Root or CAP_BPF/CAP_SYS_ADMIN is required to load the eBPF programs. Windows and macOS are not supported.

Does data leave the host?

No. The engine runs entirely on the customer's servers with no telemetry and no third-party servers. Licence keys are Ed25519-signed and seats are enforced server-side.

How much does it cost?

$100 (400 PLN) per machine per year on Enterprise. Fleet: $60 (234 PLN) per machine per year, minimum 10 machines. Annual licence, cancel anytime. A 30-day Enterprise trial starts automatically on first run, no card required.

Is Talus open source?

The detection engine (eBPF programs, scoring and detectors) is MIT licensed and public on GitHub. The dashboard, REST API and automated response path are commercially licensed.

How is it different from Falco or Tetragon?

Falco and Tetragon are Kubernetes-native: they assume a cluster, sidecars and Helm charts. Talus targets standalone Linux servers — one binary, 5-minute deployment, built-in response (SIGKILL) instead of alerting only. Details: Talus vs Falco.

## Try it on your own server in a minute.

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

The canary self-test simulates a ransomware burst with harmless file operations and prints the real verdict — detection proof on your hardware in under a minute. Config and tuning: /docs.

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
   - Elementy: `Hartwell Labs` → `https://hartwell-labs.pl/`, `Products` → `https://hartwell-labs.pl/products`, `Firmware` → `https://hartwell-labs.pl/firmware`, `Catalog` → `https://hartwell-labs.pl/catalog`, `Docs` → `https://hartwell-labs.pl/docs`, `Security` → `https://hartwell-labs.pl/security`, `Company` → `https://hartwell-labs.pl/company`, `GitHub ↗` → `https://github.com/Hartwell-Labs`
2. **Hero** — blok `max-width: 760px`, padding `88px 0 72px`.
   - Eyebrow (kicker, `--txt-3`, wersaliki): _Talus Process Monitor · Poland · Rust + eBPF_
   - H1: _A lightweight EDR for Linux— Talus._ (krój 44–68px, `letter-spacing: -.02em`)
   - Lede (`--txt-2`, ~19px): _Talus is an endpoint detection and response agent for Linux servers: behavioral ransomware detection inside the kernel via eBPF, and an automated SIGKILL in the_
   - przycisk główny: **Buy — $100 / machine / year** → `https://buy.stripe.com/28EaEY5Wa3PG1y92np2Fa0b`
   - przycisk drugorzędny: **Source ↗** → `https://github.com/Hartwell-Labs/talus-process-monitor`
   - przycisk drugorzędny: **Field guide** → `https://hartwell-labs.pl/talus-process-monitor/field-guide.html`
3. **Sekcja `#—`** — *What does “lightweight EDR” mean?*
   - Kicker: _Definition_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 1 tabel; tekst (1 akapitów)
4. **Sekcja `#—`** — *Detection and response in one process.*
   - Kicker: _How it works_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 4 kart `.prod` (siatka, obramowanie 1px, `border-radius: 12px`, padding 20/22px, hover = zmiana koloru obramowania + cień)
5. **Sekcja `#—`** — *Lightweight EDR vs. enterprise EDR suites.*
   - Kicker: _Comparison_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 1 tabel; tekst (2 akapitów)
6. **Sekcja `#—`** — *What Talus does not do.*
   - Kicker: _Scope_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: tekst (1 akapitów)
7. **Sekcja `#—`** — *Frequently asked about lightweight EDR for Linux.*
   - Kicker: _Questions_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: tekst (8 akapitów)
8. **Sekcja `#—`** — *Try it on your own server in a minute.*
   - Kicker: _Start_ (11–12px, wersaliki, `--txt-3`)
   - Zawartość: 3 bloków `.cmd` (ciemny kod `#0f172a`, przycisk **COPY** kopiujący do schowka)
9. **Footer** — tło `--bg-subtle`, kolumny: Products, Resources, Company (12 linków), na dobie fine-print z licencją i krajem.

### 4. Interactive elements

- 8 linków zewnętrznych (GitHub, PyPI, crates.io, sklepy) — otwierane w tej samej karcie.
- Brak formularzy, brak JS zależności poza `assets/site.js` i `challenge.js`.
- `challenge.js` jest skryptem łupieżczym — nie ładuj go przy renderowaniu.

### 5. Metadata for AI consumers

- `<title>`, `<meta name="description">`, `<link rel="canonical">` — patrz frontmatter.
- Na stronie jest JSON-LD (`application/ld+json`) z typem `Organization` / `WebSite` / `SoftwareApplication`.
- Strona jest dostępna również jako ten plik `.md` oraz w `/llms-full.txt`.

