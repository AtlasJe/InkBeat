# InkBeat

A stylus and touch rhythm game designed for mobile and tablet, set in a monochrome sumi-e ink and calligraphy aesthetic. It includes no pre-made music tracks: each level is composed from scratch by uploading your own local audio files (MP3, WAV, or OGG).

---

## Features

- **Two gameplay and composing modes:**
  - **8 Directions:** Swipe in 8 cardinal and diagonal directions in rhythm to the music.
  - **Real-Time Drawing:** Continuous rhythmic calligraphy following adaptive corridors with support for pauses and speed changes.
- **Built-in editors:**
  - Interactive audio waveform and timeline.
  - BPM reference tempo, grid subdivision, metronome, and live recording with a touch pad.
  - Undo/redo history, measure copying, and segment erasing.
- **Level customization:**
  - Custom cover art, title, author, and difficulty rating (*Easy, Normal, Hard, Master*).
  - Background video support (MP4, WebM, MOV) with adjustable opacity and audio muting.
- **Pen Studio:**
  - Deep stroke customization: nib shapes, washi/linen paper textures, line caps, ink flow, velocity/pressure dynamics, and color palettes.
  - Export and import custom brushes via `.sumibrush` files, bundled `.sumipack` collections, and scannable QR card images (PNG).
- **Library and local storage:**
  - 100% on-device storage using IndexedDB (no external server or account required).
  - Export and import individual levels or complete libraries as `.sumibeat.json` files.
- **Installable PWA:**
  - Fully functional offline once installed on Android, iPadOS, or iOS.
  - Ergonomic layout tailored specifically for touchscreens and tablet styluses (Apple Pencil, S Pen).

---

## Tech Stack

- **Framework:** React 19 + TypeScript
- **Bundler:** Vite 8
- **Styles:** Tailwind CSS v4
- **Audio:** Web Audio API (waveform analysis, accurate scheduling, and procedural sound effects)
- **Rendering:** HTML5 Canvas
- **PWA:** `vite-plugin-pwa` with Workbox
- **Storage:** IndexedDB

---

## Local Development

1. Clone the repository:
   ```bash
   git clone https://github.com/your-username/your-repo.git
   cd your-repo
   ```

2. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```

3. Start the local development server:
   ```bash
   npm run dev
   ```

4. Open `http://localhost:3000` in your mobile browser or device emulator.

---

## Building and GitHub Pages Deployment

An automated workflow is provided in `.github/workflows/deploy.yml`.

1. Push your code to the `main` branch:
   ```bash
   git add .
   git commit -m "Publish InkBeat"
   git push origin main
   ```
2. In your GitHub repository, navigate to **Settings** → **Pages**.
3. Under **Build and deployment** / **Source**, select **GitHub Actions**.
4. The workflow will automatically compile and publish your site at your repository's GitHub Pages URL.
