# InkBeat

Juego de ritmo táctil y con lápiz óptico diseñado para móvil y tablet, ambientado en estética de tinta y caligrafía. No incluye pistas prehechas: cada nivel se compone desde cero subiendo tus propios archivos de audio locales (MP3, WAV u OGG).

---

## Características

- **Dos modos de juego y composición:**
  - **8 Direcciones:** Desliza en 8 sentidos cardinales y diagonales al compás de la música.
  - **Dibujar en Tiempo Real:** Caligrafía rítmica continua siguiendo corredores adaptables con soporte para cambios de velocidad y pausas.
- **Editores integrados:**
  - Forma de onda del audio y línea de tiempo interactiva.
  - Ajuste de BPM, división de rejilla, metrónomo y grabación directa con pad táctil.
  - Deshacer/rehacer y herramientas para copiar compases o recortar tramos.
- **Personalización de niveles:**
  - Asignación de portada, autor y dificultad (*Fácil, Normal, Difícil, Maestro*).
  - Compatibilidad con videos de fondo (MP4, WebM, MOV) con opacidad ajustable y opción de silenciar su audio.
- **Estudio de pinceles (Pen Studio):**
  - Personalización profunda: formas de punta, textura de papel, remates, flujo, dinámicas de velocidad/presión y paleta de colores.
  - Exportación e importación de pinceles en formato `.sumibrush`, paquetes personalizados `.sumipack` y tarjetas escaneables en código QR (PNG).
- **Biblioteca y persistencia:**
  - Almacenamiento 100% local en el dispositivo a través de IndexedDB (no requiere cuenta ni servidores externos).
  - Exportación e importación de niveles individuales o bibliotecas completas en `.sumibeat.json`.
- **PWA instalable:**
  - Funciona sin conexión una vez instalada en Android, iPadOS o iOS.
  - Interfaz ergonómica pensada para pantallas táctiles y tablets con lápices ópticos (Apple Pencil, S Pen).

---

## Tecnologías utilizadas

- **Framework:** React 19 + TypeScript
- **Empaquetador y entorno:** Vite 8
- **Estilos:** Tailwind CSS v4
- **Audio:** Web Audio API (análisis de forma de onda, reproducción precisa y efectos de sonido generados en tiempo real)
- **Renderizado:** HTML5 Canvas
- **PWA:** `vite-plugin-pwa` con Workbox
- **Almacenamiento:** IndexedDB

---

## Instalación y desarrollo local

1. Clona el repositorio:
   ```bash
   git clone https://github.com/tu-usuario/tu-repositorio.git
   cd tu-repositorio
   ```

2. Instala las dependencias:
   ```bash
   npm install --legacy-peer-deps
   ```

3. Inicia el servidor de desarrollo:
   ```bash
   npm run dev
   ```

4. Abre `http://localhost:3000` en tu navegador móvil o emulador táctil.

---

## Compilación y despliegue en GitHub Pages

El proyecto incluye un flujo de trabajo automatizado en `.github/workflows/deploy.yml`.

1. Sube tu código a la rama `main`:
   ```bash
   git add .
   git commit -m "Publicar InkBeat"
   git push origin main
   ```
2. En GitHub ve a **Settings** → **Pages**.
3. En **Build and deployment** / **Source**, selecciona **GitHub Actions**.
4. La página se compilará y desplegará automáticamente en la dirección de GitHub Pages de tu repositorio.
