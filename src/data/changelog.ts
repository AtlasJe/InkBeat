export interface ChangelogEntry {
  version: string;
  label: string;
  date: string;
  summary: string;
  sections: Array<{
    heading: string;
    items: string[];
  }>;
}

export interface PreJamBaseline {
  label: string;
  date: string;
  summary: string;
  sections: Array<{
    heading: string;
    items: string[];
  }>;
}

export const CURRENT_VERSION = '1.0';

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: '1.0',
    label: 'Final / Jam Edition',
    date: 'Dec 2026',
    summary:
      'Paper-and-desk redesign across the whole app, Draw Anywhere mode, deeper gameplay polish, improved editors, and expanded brush customization.',
    sections: [
      {
        heading: 'Visual & Menu Redesign',
        items: [
          'Rebuilt the main menu as cotton paper sheets arranged on a matte dark walnut desk, complete with live brush preview and masking tape details.',
          'Extended the desk and paper theme to every screen: Compose, Brush Studio, Tutorial, Results, both editors, both play modes, and modals.',
          'Added a bespoke Game Jam Edition calligraphy banner with vermilion seal stamp to both Desk and Classic main menus.',
          'Added a Classic menu / Desk menu toggle tucked inside Settings so your layout preference saves locally.',
          'Added full bilingual support with instant English (default) / Spanish switching.',
        ],
      },
      {
        heading: 'Real-Time Draw & Gameplay Polish',
        items: [
          'Framed gameplay on a tactile paper sheet, or switched automatically to full-bleed uncropped darkened video when a level includes a background video.',
          'Added Draw Anywhere (Match Shape) modifier so you can draw from any position on the canvas while still matching the target shape and timing.',
          'Rendered completed progress fill using your active brush pigment and style instead of plain black ink.',
          'Unified the Stroke Stabilizer to a 0–5 scale across Brush Studio, Draw Editor, and live gameplay (with real-time pointer stabilization).',
          'Added automatic pause detection with on-path Pause ring markers and a scrubbable HUD progress bar.',
        ],
      },
      {
        heading: 'Expanded Brush Studio',
        items: [
          '12 nib tip shapes (Pencil, Leaf, Blossom, Star, Heart & more) and 30 ready-made presets including 2B Graphite Pencil, Oil Pastel Chalk, Fountain Ink Pool, Bamboo Leaf Brush, Cross-Hatch Sketcher, and Sakura Blossom.',
          'Dry-media paper tooth simulation: Graphite, Oil Pastel, and Cross-Hatching with adjustable tooth scale.',
          'Velocity, Pressure, and Direction reactive color modes, plus per-dab Hue Jitter, Start Ink Pool blot, and Tail Flick dry-brush whiskers.',
          'Blend modes (Normal, Multiply, Luminous), Echo Ghost Ribbon, Soft Video Glow, Paper Bleed, Wet Edge pooling, and selectable sparkle shapes.',
          '8 in-game cursors (including Pencil, Fountain nib, and Sizing Ring) with Primary, Secondary, and High Contrast cursor color modes.',
        ],
      },
      {
        heading: 'Editors & Timeline Improvements',
        items: [
          'Added automatic line straightening in the Draw Editor for straight segments and sharp direction changes/corners.',
          'Replaced the small horizontal scrollbar in the 8-Directions Editor with a tactile full-song overview scrubber bar and -5s / +5s step buttons.',
          'Moved the Live recording pad permanently to the left and expanded it when live recording is active.',
          'Added this in-game changelog with a Before the Jam comparison view.',
        ],
      },
    ],
  },
];

export const PRE_JAM_BASELINE: PreJamBaseline = {
  label: 'Before the Jam (Beta Baseline)',
  date: 'Pre-Jam',
  summary:
    'Core rhythm engine, editors, audio pipeline, and initial monochrome UI that already existed before the Game Jam started.',
  sections: [
    {
      heading: 'Playable Modes & Gameplay',
      items: [
        '8-Directions flick rhythm mode with directional pad, keyboard/mouse/touch input, timing windows, combo, and accuracy grading.',
        'Real-Time Draw mode with continuous curved path guides, corridor tolerance checks, and basic progress fill.',
        'Built-in Assists and modifiers: Auto Mode, Playback Speed, Corridor Width, Guide/Trail toggles, and Survival modes (Life / Sudden Death).',
        'Results screen displaying score, accuracy, combo, and timing breakdown.',
      ],
    },
    {
      heading: 'Editors & Level Format',
      items: [
        'Original 8-Directions editor with timeline grid, waveform display, flick note placement, hold chains, and live pad recording.',
        'Original Draw editor with freehand stroke recording, basic smoothing toggle, segment erasing, and wipe/redraw controls.',
        'Local song library with audio upload, IndexedDB storage, level metadata, cover image/video background customization, and .sumibeat.json import/export.',
      ],
    },
    {
      heading: 'Brush Studio (Initial Version)',
      items: [
        'Classic monochrome Brush Studio with 20 presets, custom brush saving, color swatches, pressure/taper dynamics, 7 tip shapes, paper textures, dashed/parallel lines, and 5 cursors.',
        'Brush sharing via compact QR code cards and .sumibrush / brush pack export & import.',
      ],
    },
    {
      heading: 'Original Interface & Guides',
      items: [
        'Flat classic black-and-white interface with top header navigation and Spanish-first copy.',
        'Basic in-app Tutorial screen explaining 8-Directions and Draw Mode mechanics.',
      ],
    },
  ],
};
