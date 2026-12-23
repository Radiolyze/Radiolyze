# Keyboard Shortcuts

The app has an overview of its own: user menu (top right) → **Keyboard Shortcuts**.

Except for the combinations with `Ctrl`, shortcuts do not work while the cursor is in a text field. On a Mac, `Cmd` works like `Ctrl`.

---

## General (All Modes)

| Shortcut | Action |
|---|---|
| `Ctrl + S` | Save findings and impression |
| `Ctrl + Enter` | Approve report (opens the approval dialog, if the report can be approved) |

## Voice Dictation

| Shortcut | Action |
|---|---|
| `Ctrl + M` | Toggle microphone on / off |

---

## Stack Viewer (Standard 2D)

### Tools

| Shortcut | Action |
|---|---|
| `Z` | Switch to Zoom mode |
| `P` | Switch to Pan mode |
| `M` | Activate measurement (ruler) tool |
| `R` | Reset zoom, position and window, go to the first image, activate the Window/Level tool |

### Navigation

| Shortcut | Action |
|---|---|
| `↑` or `W` | Previous image |
| `↓` or `S` | Next image |
| Mouse scroll | Scroll through images |

### Mouse Controls (Stack)

| Control | Action |
|---|---|
| Left-click + drag | Active tool (zoom, pan, measure, window/level) |
| Scroll | Scroll through images |

The Window/Level tool is only available in the toolbar. The tooltip there names `W`, which goes to the previous image instead.

---

## MPR Viewer (Multi-Planar Reconstruction)

Available for CT, MR and PET series with at least 10 images.

### Layout

| Shortcut | Action |
|---|---|
| `1` | Maximise axial view |
| `2` | Maximise sagittal view |
| `3` | Maximise coronal view |
| `Esc` | Reset: show all three planes, MIP off |

Pressing the same number again also shows all three planes.

### Projection

| Shortcut | Action |
|---|---|
| `M` | Toggle MIP (Maximum Intensity Projection) |

### Mouse Controls (MPR)

| Control | Action |
|---|---|
| Left-click | Move crosshair |
| Right-click + drag | Pan |
| `Shift` + left-click + drag | Window / Level |

---

## 3D Viewer (Volume Rendering / VRT)

Available for CT, MR and PET series with at least 10 images.

### Presets

The presets are made for CT.

| Shortcut | Action |
|---|---|
| `1` | Bone preset |
| `2` | Lung preset |
| `3` | Soft tissue preset |
| `4` | Angiography preset |
| `5` | Muscle / Bone preset |

### Anatomical Views

| Shortcut | Action |
|---|---|
| `A` | Anterior view |
| `P` | Posterior view |
| `L` | Left lateral view |
| `R` | Right lateral view |
| `S` | Superior (cranial) view |
| `I` | Inferior (caudal) view |

### Mouse Controls (3D)

| Control | Action |
|---|---|
| Left-click + drag | Rotate model |
| Right-click + drag | Pan |
| `Esc` | Reset camera, preset and settings |

---

!!! note "Shortcuts by viewer mode"
    Some keys (`M`, `P`, `R`, `S`) have different actions depending on whether you are in Stack, MPR, or 3D view. The buttons above the image show the active mode.
