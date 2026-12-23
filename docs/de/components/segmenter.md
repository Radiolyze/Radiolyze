# 3D-Segmentierung & Mesh-Viewer

Radiolyze kann ein CT-Volumen in navigierbare 3D-Modelle (Meshes) mit auswählbaren
Gewebeschichten umwandeln. Die Pipeline läuft als separater Microservice (`segmenter`),
analog zu vLLM und MedASR, damit Segmentierung niemals den Haupt-Workflow blockiert.

!!! danger "Nur Forschung & Lehre — nicht für Diagnostik"
    Diese 3D-Segmentierungs-/Mesh-Pipeline ist **nicht für klinischen Einsatz oder diagnostische Zwecke** bestimmt.
    Nutzung **ausschließlich für Forschung und Lehre** (anonymisierte oder synthetische Daten).

    Siehe: [Disclaimer](../legal/disclaimer.md)

## Architektur (Überblick)

```
Browser (vtk.js MeshViewer)
   │  POST /api/v1/segmentation/jobs
   ▼
FastAPI Orchestrator  ──RQ enqueue──▶  worker-segmentation
   │ (SegmentationJob + Audit)           │ HTTP
   │                                     ▼
   ◀──────────── shared volume ── services/segmenter
                 /data/segmentations/    (FastAPI + SimpleITK + trimesh)
                   └─ <job_id>/
                      manifest.json
                      masks/<id>_<name>.nii.gz
                      meshes/<id>.glb
                      meshes/<id>.vtp
```

- Backend und Segmenter mounten dasselbe Docker-Volume (`seg-data`). Mesh-Downloads
  werden vom Orchestrator direkt aus dem lokalen Artefakt-Verzeichnis gestreamt.
- `job_id`s werden vom Orchestrator erzeugt (Identity/Ownership liegt dort); der Segmenter nutzt
  sie nur als Verzeichnisnamen.

## UI: MeshViewer (Frontend)

Der MeshViewer ist ein eigener Viewer-Modus:

- Umschaltung über den **3D Modell**-Button (**nur CT**, **≥30 Frames**).
- Job-Start via Preset (`bone` / `total`) und **3D-Modell generieren**.
- Labels werden **lazy** nachgeladen (Top-N zuerst, Rest beim Aktivieren).
- Pro Label: Sichtbarkeit, Opacity, Farbe (mit Reset); Suche/Sortierung/Minimum-Volumen.
- **Clip-Plane**: globales Clipping entlang X/Y/Z, Position in mm.
- **An PACS senden**: erscheint nur, wenn ein DICOM SEG erzeugt wurde (`manifest.dicom_seg`).

## Milestones (Pipeline-Reife)

| Milestone | Status | Capability |
|---|---|---|
| **M1** | fertig | CT-Knochen über HU-Schwellwert (ohne ML, ohne GPU) |
| **M2** | fertig | TotalSegmentator, viele Organe (~104 Klassen), immer mit dem schnellen 3-mm-Modell |
| **M3** | fertig | Feinschliff, Lazy Loading, ROCm-Overlay, Audit-Details |
| **M4** | fertig | DICOM-SEG-Export zurück nach Orthanc |

## Endpoints (Backend API)

| Route | Methode | Zweck |
|---|---|---|
| `/api/v1/segmentation/jobs` | POST | Job starten (`preset = bone \| total`) |
| `/api/v1/segmentation/jobs/{id}` | GET | Status + Manifest (falls verfügbar) |
| `/api/v1/segmentation/jobs/{id}/manifest` | GET | Nur Manifest |
| `/api/v1/segmentation/jobs/{id}/mesh/{label_id}?format=glb\|vtp` | GET | Mesh streamen (GLB/VTP) |
| `/api/v1/segmentation/jobs/{id}/mask/{label_id}` | GET | NIfTI Maske streamen |
| `/api/v1/segmentation/jobs/{id}/push-to-pacs` | POST | DICOM SEG in Orthanc hochladen (opt-in) |
| `/api/v1/segmentation/jobs/{id}` | DELETE | Laufenden Job stoppen, Job-Row + Artefakte löschen |

## Wie ein Job abläuft

- Segmentierungen haben eine eigene Queue (`segmentation`) und einen eigenen Worker (`worker-segmentation`). KI-Jobs warten nicht auf sie.
- Der Segmenter führt jede in **einem eigenen Prozess** aus, eine nach der anderen. Statusabfragen beantwortet er währenddessen weiter, und ein Job, dem der Speicher ausgeht, reißt den Dienst nicht mit.
- Der Zustand steht in `<job_id>/status.json`. Ein erneut gesendeter Job, etwa nach einem Verbindungsabbruch, übernimmt die laufende Berechnung.
- **Wiederholungen:** Waren PACS oder Segmenter nicht erreichbar, läuft der Job nach 10, 30 und 60 Sekunden erneut. Eine ungeeignete Serie, zu wenig Speicher und ein Timeout schlagen sofort fehl, weil ein weiterer Versuch genauso enden würde.
- Nach `SEGMENTATION_JOB_TIMEOUT` (30 Minuten) wird die Berechnung abgebrochen. Ohne GPU dauert `total` sehr viel länger als `bone`.
- Stirbt der Worker, gibt die Queue den Job innerhalb von etwa zehn Minuten erneut an einen Worker. Nach 20 Minuten ohne Lebenszeichen gilt er als fehlgeschlagen.

## Welche Serien segmentiert werden können

Volumen und Positionen stimmen nur, wenn die Schichten ein regelmäßiges Gitter bilden.
Schichten werden entlang der Normalen ihrer Ebene sortiert, in jeder Orientierung, und der
Schichtabstand wird aus ihren Positionen bestimmt; `SliceThickness` und `SpacingBetweenSlices`
werden dafür nicht verwendet. Ein Job **schlägt mit Begründung fehl**, wenn

- Position, Orientierung oder Pixelabstand fehlen oder ungültig sind,
- Schichten fehlen, ungleichmäßig verteilt sind oder an derselben Position liegen,
- Orientierung, Matrixgröße oder Pixelabstand innerhalb der Serie wechseln,
- die Gantry gekippt war,
- die Serie ein Multi-Frame-Objekt ist.

Die 2D-Schichten für MedGemma brauchen das Gitter nicht und funktionieren weiterhin.

## Manifest (Artefakt-Index)

Der Segmenter schreibt `manifest.json` pro Job. Beispiel:

```json
{
  "job_id": "...",
  "preset": "bone",
  "source": { "study_uid": "...", "series_uid": "...", "modality": "CT" },
  "volume": {
    "spacing": [0.7, 0.7, 1.5],
    "origin":  [10.0, -5.0, 100.0],
    "direction": [1, 0, 0, 0, 1, 0, 0, 0, 1],
    "shape": [32, 32, 24]
  },
  "labels": [
    {
      "id": 1, "name": "bone",
      "color": [0.93, 0.87, 0.74],
      "volume_ml": 162.4, "voxel_count": 81234,
      "vertex_count": 2048, "face_count": 4090,
      "mask_url": "/jobs/<id>/mask/1",
      "mesh_url": "/jobs/<id>/mesh/1",
      "vtp_url":  "/jobs/<id>/mesh/1?format=vtp"
    }
  ]
}
```

Die `id` eines Labels ist innerhalb eines Jobs eindeutig. Bei `total` ist sie die Position der
Klasse in der sortierten Liste der TotalSegmentator-Klassen. Ein Organ behält also seine ID,
solange sich die Klassen von TotalSegmentator nicht ändern.

`volume.{spacing, origin, direction}` spiegeln die DICOM-Geometrie, damit ein DICOM-SEG Writer
den Frame of Reference rekonstruieren kann, ohne die Originalserie erneut zu lesen.

## Koordinatenrahmen

Mesh-Vertices werden in **LPS World Coordinates** (DICOM-Standard) geschrieben.
Die Transformation entspricht dem ITK voxel-to-physical mapping:

```
physical = origin + direction · (i · sx, j · sy, k · sz)
```

## Audit-Events

Segmentierungsjobs emittieren Audit-Events über den bestehenden `add_audit_event` Helper:

| Event | Quelle | Wo |
|---|---|---|
| `segmentation_queued` | api | `POST /jobs` |
| `segmentation_started` | worker | RQ task started |
| `segmentation_retry_scheduled` | worker | fehlgeschlagen, wird erneut versucht |
| `segmentation_completed` | worker | manifest written |
| `segmentation_failed` | worker | timeout / error |
| `segmentation_mesh_accessed` (optional) | api | mesh/mask GET (wenn aktiviert) |
| `segmentation_pushed_to_pacs` | api | `POST /push-to-pacs` ok |
| `segmentation_push_failed` | api | SEG fetch / STOW-RS upload failed |

`segmentation_mesh_accessed` ist standardmäßig **aus**, da UI-Sessions sonst sehr viele Rows erzeugen.

## Performance-Budget (Meshes)

Standard-Parameter reduzieren die Mesh-Größe für den Browser. Das Ziel ist ein schnelles initiales
Laden plus Lazy Loading beim Umschalten von Labels: Der Browser lädt zuerst die VTP-Dateien der
zehn größten Labels, die übrigen beim Einschalten.

Tuning über `MESH_MAX_FACES` (Default `20000`) möglich.

## DICOM SEG Export (Push-to-PACS)

Nach dem Meshing schreibt der Segmenter optional eine multi-class DICOM Segmentation IOD (`segmentation.dcm`)
mittels [`highdicom`](https://github.com/ImagingDataCommons/highdicom). Das SEG referenziert die
Original-CT-Slices (SOP Instance UIDs), sodass DICOM-SEG-fähige Viewer (z.B. 3D Slicer, OHIF, MITK)
die Segmentierung als Overlay darstellen können.

Die Segmente bilden eine sich gegenseitig ausschließende Label-Map: Bei Überlappung gewinnt die
kleinere Struktur (`app/dicom_seg.py:_order_masks`). Jedes Segment trägt seinen SNOMED-CT-Type-Code
und eine aus der Label-Palette abgeleitete Anzeigefarbe.

Der Export ist **opt-in**: Der UI-Button „An PACS senden“ erscheint nur nach erfolgreichem Run und nur wenn
das Manifest `dicom_seg` enthält. Der Backend-Call ist `POST /api/v1/segmentation/jobs/{id}/push-to-pacs`.

Um die SEG-Erzeugung komplett zu deaktivieren (z.B. in reinen Research-Setups ohne PACS), setze:
`SEGMENTATION_GENERATE_DICOM_SEG=false`.

## Konfiguration

| Variable | Default | Zweck |
|---|---|---|
| `SEGMENTER_URL` | `http://segmenter:8200` | Orchestrator → Segmenter Base URL |
| `SEGMENTER_API_KEY` | *(nicht gesetzt)* | Shared Secret, erforderlich auf jeder Segmenter-Route außer `/health`. `docker-compose.yml` verlangt es und reicht es an alle drei Dienste weiter |
| `SEGMENTATION_DATA_DIR` | `/data/segmentations` | Shared Volume Mount |
| `SEGMENTATION_JOB_TIMEOUT` | `1800` | Wie lange eine Segmentierung dauern darf (s); für `backend` und `worker-segmentation` setzen |
| `SEGMENTATION_QUEUE_NAME` | `segmentation` | Queue; der Worker muss mit demselben Namen gestartet werden |
| `SEGMENTER_MAX_PARALLEL_JOBS` | `1` | Gleichzeitige Segmentierungen; jede braucht mehrere GB Speicher |
| `SEGMENTATION_POLL_INTERVAL` | `3` | Worker Poll Cadence (s) |
| `BONE_HU_THRESHOLD` | `300` | HU Cutoff für `bone` |
| `SEGMENTER_MAX_PARALLEL_WADO` | `8` | Concurrent WADO Instanz-Fetches |
| `MESH_MAX_FACES` | `20000` | Decimation Ceiling pro Label |
| `SEGMENTATION_AUDIT_MESH_DOWNLOADS` | `false` | Audit jede Mesh/Mask GET |
| `SEGMENTATION_GENERATE_DICOM_SEG` | `true` | `segmentation.dcm` schreiben |
| `MEDGEMMA_VOLUME_MAX_SLICES` | `64` | Schichten pro Volumen für die KI (höchstens 85) |
| `MEDGEMMA_VOLUME_WINDOW_PRESET` | `auto` | Fensterung dieser Schichten |
| `MEDGEMMA_VOLUME_STRATEGY` | `uniform` | Auswahl der Schichten: `uniform` oder `central` |
| `MEDGEMMA_VOLUME_RESIZE` | `896` | Seitenlänge der Bilder in Pixeln |

## Lokale Validierung (Entwicklung)

Ohne Docker können die Testsuites den HTTP-Surface und den voxel→LPS Pipeline-Teil abdecken:

```bash
# Backend orchestrator
pytest backend/tests/test_segmentation_api.py

# Segmenter microservice
pytest services/segmenter/tests/

# Frontend MeshViewer
npm test -- src/components/Viewer/__tests__/MeshViewer.test.tsx
```

## Lizenzhinweise (Modelle / Third-Party)

- Das `bone` Preset ist HU-Thresholding und enthält keine Drittanbieter-Gewichte.
- Das `total` Preset nutzt TotalSegmentator / nnU-Net (Attribution wird im UI angezeigt).

