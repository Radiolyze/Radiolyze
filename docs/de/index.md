---
hide:
  - toc
  - navigation
---

<div class="rl-hero" markdown>

# Radiolyze

**Radiologie-Workflow-System mit KI-gestützter Befunderstellung, DICOM-Viewer,
Spracherkennung und Audit-Logging.**

<span class="rl-badge rl-badge--research">:material-flask: Nur Forschung &amp; Lehre</span>

<div class="rl-hero-actions" markdown>
[Schnellstart &nbsp; :material-rocket-launch:](getting-started/quickstart.md){ .md-button .md-button--primary }
[Arzt-Leitfaden &nbsp; :material-stethoscope:](doctors/index.md){ .md-button }
[GitHub &nbsp; :fontawesome-brands-github:](https://github.com/radiolyze/radiolyze){ .md-button }
</div>

</div>

!!! danger "Nur Forschung & Lehre — kein Medizinprodukt"
    Radiolyze ist **KEIN zugelassenes Medizinprodukt** und **nicht für klinischen Einsatz oder diagnostische Zwecke** bestimmt.
    Nutzung **ausschließlich für Forschung und Lehre** (nur anonymisierte oder synthetische Daten).

    Vollständiger Disclaimer: [Disclaimer](legal/disclaimer.md)

![Radiolyze UI (Screenshot)](../assets/screenshot-radiolyze.png)

---

## Wo möchten Sie starten?

<div class="grid cards" markdown>

-   :material-stethoscope: **Ich bin Radiologin / Arzt**

    Lernen Sie, wie Sie Radiolyze für die tägliche Befundung nutzen: DICOM-Viewer, KI-gestützte Findings, Sprachdiktat und Freigabe-Workflow.

    [:octicons-arrow-right-24: Arzt-Leitfaden](doctors/index.md)

-   :material-rocket-launch: **Ich bin neu hier**

    In 5 Minuten startklar mit Docker und den integrierten Demo-Daten.

    [:octicons-arrow-right-24: Schnellstart](getting-started/quickstart.md)

-   :material-flask: **Ich bin Forscher / KI-Spezialist**

    KI-Modell (MedGemma) verstehen, Inferenz-Backend austauschen, Outputs validieren und die Datenpipeline erkunden.

    [:octicons-arrow-right-24: Forscher-Leitfaden](research/index.md)

-   :material-server: **Ich bin IT-Administrator**

    Radiolyze auf einem eigenen Server oder in einer Private Cloud deployen, konfigurieren, absichern und überwachen.

    [:octicons-arrow-right-24: Administrations-Leitfaden](admin/index.md)

-   :material-code-braces: **Ich bin Entwickler**

    Entwicklungsumgebung einrichten, Architektur verstehen und zum Projekt beitragen.

    [:octicons-arrow-right-24: Entwicklungs-Setup](development/setup.md)

-   :material-scale-balance: **Ich bin Compliance-Beauftragter**

    Sehen, was vorhanden ist und was fehlt: EU-AI-Act-Mapping, Entwurf zum Risikomanagement, Datenschutz, Nachweise. Eine Konformitätsbewertung hat nicht stattgefunden.

    [:octicons-arrow-right-24: Compliance-Übersicht](compliance/checklist.md)

</div>

---

## Kernfunktionen

<div class="grid cards" markdown>

-   :material-monitor: **DICOM-Viewer**

    Cornerstone.js-basierter Stack-Viewer mit Tools (Zoom, Pan, Fensterung, Messungen), Seriennavigation und Prior-Studies-Vergleich.

    [:octicons-arrow-right-24: Viewer-Dokumentation](components/viewer.md)

-   :material-brain: **KI-gestützte Befundung**

    MedGemma entwirft auf Anforderung Befund und Beurteilung aus Bildern und Text. Der Text ist ein Vorschlag; der angemeldete Benutzer bearbeitet und unterschreibt.

    [:octicons-arrow-right-24: Workflows](workflows/overview.md)

-   :material-microphone: **Sprachdiktat (ASR)**

    MedASR oder selbst-gehostetes Whisper für medizinisches Diktat. Der Text kommt in den Befund, sobald die Aufnahme gestoppt wird.

    [:octicons-arrow-right-24: Fast-Reporting-Workflow](workflows/fast-report.md)

-   :material-shield-check: **Unterstützung für Anforderungen des EU AI Act**

    Audit-Log mit prüfbarer Hash-Kette, Status und Modell jedes KI-Ergebnisses, Unterschrift durch einen Menschen. Ob das die Anforderungen erfüllt, wurde nicht bewertet.

    [:octicons-arrow-right-24: Compliance-Dokumentation](compliance/checklist.md)

</div>

---

## Schnellstart

```bash
# Einmalig: Zugangsdaten für eine lokale Testumgebung
cp env.dev .env

# Kompletten Stack starten (CPU-Modus, inkl. Demo-DICOM-Daten)
docker compose up --build
```

Dann [http://localhost:5173](http://localhost:5173) im Browser öffnen und mit `admin` / `admin` anmelden.

Für GPU-Beschleunigung, Produktions-Deployment und weitere Optionen → [Schnellstart-Leitfaden](getting-started/quickstart.md)

---

!!! warning "Nicht produktionsreif ohne weitere Konfiguration"
    Radiolyze ist eine Referenzimplementierung. Ohne weitere Arbeit **nicht produktionsreif**:
    eigene Zugangsdaten, HTTPS (`docker/compose/prod.yml`), Security-Hardening und Validierung sind erforderlich.
    Siehe [Administrations-Leitfaden](admin/index.md) und [Compliance-Checkliste](compliance/checklist.md).
