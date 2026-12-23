import { useCallback, useEffect, useState } from 'react';
import { CreateLevelView } from './components/CreateLevelView';
import { DeskHeader } from './components/DeskHeader';
import { DeskMenuView } from './components/DeskMenuView';
import { DirectionsEditor } from './components/DirectionsEditor';
import { DirectionsPlayer } from './components/DirectionsPlayer';
import { DrawEditor } from './components/DrawEditor';
import { DrawPlayer } from './components/DrawPlayer';
import { GuideView } from './components/GuideView';
import { LibraryView } from './components/LibraryView';
import { PenStudio } from './components/PenStudio';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ResultsView } from './components/ResultsView';
import { BottomNav, TopBar } from './components/TopBar';
import { useLanguage } from './lib/i18n';
import {
  clearAllLevels,
  deleteLevel,
  duplicateLevel,
  getLevelVideo,
  getLevelWithAudio,
  listLevels,
  saveLevel,
  updateLevelScore,
} from './lib/storage';
import {
  exportAllLevels,
  exportSingleLevel,
  importSumiBeatFile,
} from './lib/exportImport';
import {
  DEFAULT_PEN_CONFIG,
  normalizePenConfig,
  type AppView,
  type AudioFileRecord,
  type LevelRecord,
  type PlayModifiers,
  type PlayResult,
  type SurvivalMode,
  type VideoFileRecord,
} from './types/game';

const MODIFIERS_KEY = 'sumibeat-modifiers-v1';
const MENU_STYLE_KEY = 'inkbeat-menu-style-v1';

type MenuStyle = 'desk' | 'classic';

function loadInitialMenuStyle(): MenuStyle {
  try {
    const raw = localStorage.getItem(MENU_STYLE_KEY);
    if (raw === 'classic' || raw === 'desk') return raw;
  } catch {
    // Ignore storage read issues
  }
  return 'desk';
}

function loadInitialModifiers(): PlayModifiers {
  try {
    const raw = localStorage.getItem(MODIFIERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayModifiers>;
      const rawOffset = typeof parsed.audioOffsetMs === 'number' ? parsed.audioOffsetMs : 0;
      const clampedOffset = Math.max(-200, Math.min(200, Math.round(rawOffset)));
      const rate =
        parsed.playbackRate === 0.75 || parsed.playbackRate === 1 || parsed.playbackRate === 1.25
          ? parsed.playbackRate
          : 1;
      const survivalMode: SurvivalMode =
        parsed.survivalMode === 'life' || parsed.survivalMode === 'sudden-death'
          ? parsed.survivalMode
          : 'off';
      return {
        inkTrailMode: parsed.inkTrailMode ?? 'fast-fade',
        corridorWidthScale: parsed.corridorWidthScale ?? 1.0,
        drawFreePosition: parsed.drawFreePosition ?? false,
        previewNextStroke: parsed.previewNextStroke ?? false,
        sfxEnabled: parsed.sfxEnabled ?? true,
        assistsEnabled: parsed.assistsEnabled ?? true,
        autoPlay: parsed.autoPlay ?? false,
        audioOffsetMs: clampedOffset,
        playbackRate: rate,
        hapticsEnabled: parsed.hapticsEnabled ?? true,
        survivalMode,
        penConfig: normalizePenConfig(parsed.penConfig),
      };
    }
  } catch {
    // Ignore storage read issues
  }
  return {
    inkTrailMode: 'fast-fade',
    corridorWidthScale: 1.0,
    drawFreePosition: false,
    previewNextStroke: false,
    sfxEnabled: true,
    assistsEnabled: true,
    autoPlay: false,
    audioOffsetMs: 0,
    playbackRate: 1,
    hapticsEnabled: true,
    survivalMode: 'off',
    penConfig: { ...DEFAULT_PEN_CONFIG },
  };
}

export default function App() {
  const { tr } = useLanguage();
  const [view, setView] = useState<AppView>('LIBRARY');
  const [levels, setLevels] = useState<LevelRecord[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [modifiers, setModifiers] = useState<PlayModifiers>(loadInitialModifiers);
  const [menuStyle, setMenuStyle] = useState<MenuStyle>(loadInitialMenuStyle);

  const handleChangeMenuStyle = (next: MenuStyle) => {
    setMenuStyle(next);
    try {
      localStorage.setItem(MENU_STYLE_KEY, next);
    } catch {
      // Ignore storage write issues
    }
  };

  const [activeSession, setActiveSession] = useState<{
    level: LevelRecord;
    audioData: ArrayBuffer;
    peaks?: number[];
    video?: VideoFileRecord | null;
  } | null>(null);

  const [lastResult, setLastResult] = useState<PlayResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshLibrary = useCallback(async () => {
    try {
      const all = await listLevels();
      setLevels(all);
    } catch {
      setLoadError(
        tr(
          'Could not access local level storage.',
          'No se pudo acceder al almacenamiento local de niveles.'
        )
      );
    } finally {
      setIsLoadingLibrary(false);
    }
  }, [tr]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  const handleChangeModifiers = (next: PlayModifiers) => {
    setModifiers(next);
    try {
      localStorage.setItem(MODIFIERS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write issues
    }
  };

  const handleCreatedLevel = async (
    level: LevelRecord,
    audio: AudioFileRecord,
    peaks: number[],
    video?: VideoFileRecord
  ) => {
    await saveLevel(level, audio, video);
    await refreshLibrary();
    setActiveSession({ level, audioData: audio.data, peaks, video: video ?? null });
    setView(level.mode === 'directions' ? 'EDITOR_DIRECTIONS' : 'EDITOR_DRAW');
  };

  const openLevelFor = async (level: LevelRecord, target: 'play' | 'edit') => {
    setLoadError(null);
    const [full, video] = await Promise.all([
      getLevelWithAudio(level.id),
      getLevelVideo(level.id),
    ]);
    if (!full) {
      setLoadError(
        tr(
          'Local audio file not found for this level.',
          'No se encontró el archivo de audio local para este nivel.'
        )
      );
      return;
    }
    setActiveSession({ level: full.level, audioData: full.audio.data, video });
    if (target === 'play') {
      setView('PLAYING');
    } else {
      setView(full.level.mode === 'directions' ? 'EDITOR_DIRECTIONS' : 'EDITOR_DRAW');
    }
  };

  const handleSaveEditedLevel = async (
    updated: LevelRecord,
    updatedVideo?: VideoFileRecord | null
  ) => {
    await saveLevel(updated);
    setActiveSession((prev) =>
      prev
        ? {
            ...prev,
            level: updated,
            video: updatedVideo !== undefined ? updatedVideo : prev.video,
          }
        : null
    );
    await refreshLibrary();
  };

  const handleTestPlayFromEditor = async (updated: LevelRecord) => {
    await saveLevel(updated);
    setActiveSession((prev) => (prev ? { ...prev, level: updated } : null));
    await refreshLibrary();
    setView('PLAYING');
  };

  const handlePlayComplete = async (result: PlayResult) => {
    setLastResult(result);
    const isPracticeSlow = result.playbackRate !== undefined && result.playbackRate < 1;
    if (!result.wasAuto && !isPracticeSlow && !result.failed) {
      const updated = await updateLevelScore(
        result.levelId,
        result.score,
        result.accuracy,
        result.maxCombo
      );
      if (updated) {
        setActiveSession((prev) => (prev ? { ...prev, level: updated } : null));
      }
      await refreshLibrary();
    }
    setView('RESULTS');
  };

  const handleDuplicate = async (levelId: string) => {
    await duplicateLevel(levelId);
    await refreshLibrary();
  };

  const handleDelete = async (levelId: string) => {
    await deleteLevel(levelId);
    await refreshLibrary();
  };

  const handleClearAllLevels = async () => {
    await clearAllLevels();
    setActiveSession(null);
    await refreshLibrary();
  };

  const handleExportLevel = async (levelId: string, overrideLevel?: LevelRecord) => {
    setLoadError(null);
    const ok = await exportSingleLevel(levelId, overrideLevel);
    if (!ok) {
      setLoadError(
        tr(
          'Could not export this level because its local audio track is missing.',
          'No se pudo exportar este nivel porque falta su pista de audio local.'
        )
      );
    }
  };

  const handleExportAll = async (): Promise<number> => {
    setLoadError(null);
    return exportAllLevels();
  };

  const handleImportFile = async (file: File): Promise<number> => {
    setLoadError(null);
    const imported = await importSumiBeatFile(file);
    await refreshLibrary();
    return imported.length;
  };

  const handleSaveLevelFromLibrary = async (updated: LevelRecord) => {
    await saveLevel(updated);
    await refreshLibrary();
  };

  // Fullscreen studio/gameplay views render their own compact bar
  if (view === 'EDITOR_DIRECTIONS' && activeSession) {
    return (
      <DirectionsEditor
        level={activeSession.level}
        audioData={activeSession.audioData}
        initialPeaks={activeSession.peaks}
        theme={menuStyle}
        activePenConfig={modifiers.penConfig}
        onSave={handleSaveEditedLevel}
        onExport={(updated) => handleExportLevel(updated.id, updated)}
        onTestPlay={handleTestPlayFromEditor}
        onBack={() => setView('LIBRARY')}
      />
    );
  }

  if (view === 'EDITOR_DRAW' && activeSession) {
    return (
      <DrawEditor
        level={activeSession.level}
        audioData={activeSession.audioData}
        initialPeaks={activeSession.peaks}
        theme={menuStyle}
        activePenConfig={modifiers.penConfig}
        onSave={handleSaveEditedLevel}
        onExport={(updated) => handleExportLevel(updated.id, updated)}
        onTestPlay={handleTestPlayFromEditor}
        onBack={() => setView('LIBRARY')}
      />
    );
  }

  if (view === 'PLAYING' && activeSession) {
    if (activeSession.level.mode === 'directions') {
      return (
        <DirectionsPlayer
          level={activeSession.level}
          audioData={activeSession.audioData}
          videoData={activeSession.video}
          modifiers={modifiers}
          theme={menuStyle}
          onChangeModifiers={handleChangeModifiers}
          onComplete={(res) => void handlePlayComplete(res)}
          onExit={() => setView('LIBRARY')}
        />
      );
    }

    return (
      <DrawPlayer
        level={activeSession.level}
        audioData={activeSession.audioData}
        videoData={activeSession.video}
        modifiers={modifiers}
        theme={menuStyle}
        onChangeModifiers={handleChangeModifiers}
        onComplete={(res) => void handlePlayComplete(res)}
        onExit={() => setView('LIBRARY')}
      />
    );
  }

  if (menuStyle === 'desk') {
    if (view === 'LIBRARY') {
      return (
        <div className="desk-mode">
          <DeskMenuView
            levels={levels}
            isLoading={isLoadingLibrary}
            loadError={loadError}
            modifiers={modifiers}
            onChangeModifiers={handleChangeModifiers}
            onSwitchToClassic={() => handleChangeMenuStyle('classic')}
            onCreateNew={() => {
              setLoadError(null);
              setView('CREATE');
            }}
            onOpenGuide={() => setView('GUIDE')}
            onOpenPenStudio={() => setView('PEN_STUDIO')}
            onPlayLevel={(lvl) => void openLevelFor(lvl, 'play')}
            onEditLevel={(lvl) => void openLevelFor(lvl, 'edit')}
            onUpdateLevel={handleSaveLevelFromLibrary}
            onDuplicateLevel={(id) => void handleDuplicate(id)}
            onExportLevel={(id) => void handleExportLevel(id)}
            onExportAllLevels={handleExportAll}
            onImportFile={handleImportFile}
            onDeleteLevel={(id) => void handleDelete(id)}
            onClearAllLevels={() => void handleClearAllLevels()}
          />
          <OfflineIndicator />
        </div>
      );
    }

    return (
      <div className="desk-surface desk-mode min-h-[100dvh] w-full overflow-x-clip px-4 py-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-7 sm:py-7 lg:px-10 lg:py-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
          <DeskHeader
            onBackToMenu={() => {
              setLoadError(null);
              setView('LIBRARY');
            }}
          />

          {loadError && (
            <div
              role="status"
              className="paper-sheet ink-sketch-box max-w-md px-4 py-2.5 text-[15px] font-medium text-[#171513]"
            >
              {loadError}
            </div>
          )}

          {view === 'PEN_STUDIO' && (
            <PenStudio
              variant="page"
              theme="desk"
              penConfig={modifiers.penConfig}
              inkTrailMode={modifiers.inkTrailMode}
              onChangePenConfig={(penConfig) =>
                handleChangeModifiers({ ...modifiers, penConfig })
              }
              onChangeInkTrailMode={(inkTrailMode) =>
                handleChangeModifiers({ ...modifiers, inkTrailMode })
              }
              onClose={() => setView('LIBRARY')}
            />
          )}

          {view === 'CREATE' && (
            <CreateLevelView
              theme="desk"
              onCancel={() => setView('LIBRARY')}
              onCreated={handleCreatedLevel}
            />
          )}

          {view === 'GUIDE' && (
            <GuideView
              theme="desk"
              onCreateNew={() => setView('CREATE')}
              onBack={() => setView('LIBRARY')}
            />
          )}

          {view === 'RESULTS' && lastResult && activeSession && (
            <ResultsView
              theme="desk"
              result={lastResult}
              onRetry={() => setView('PLAYING')}
              onEdit={() =>
                setView(
                  activeSession.level.mode === 'directions'
                    ? 'EDITOR_DIRECTIONS'
                    : 'EDITOR_DRAW'
                )
              }
              onExport={() =>
                void handleExportLevel(activeSession.level.id, activeSession.level)
              }
              onBackToLibrary={() => setView('LIBRARY')}
            />
          )}
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[840px] flex-col bg-[#FAFAFA] pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:border-x md:border-[#E5E5E5]">
      <TopBar
        onNavigateHome={() => {
          setLoadError(null);
          setView('LIBRARY');
        }}
        onCreateNew={() => {
          setLoadError(null);
          setView('CREATE');
        }}
      />

      {loadError && (
        <div className="mt-4 px-3.5 sm:px-5">
          <div className="border border-[#0A0A0A] bg-[#FFFFFF] px-4 py-3 text-xs sm:text-sm font-medium text-[#0A0A0A]">
            {loadError}
          </div>
        </div>
      )}

      {view === 'LIBRARY' && (
        <LibraryView
          levels={levels}
          isLoading={isLoadingLibrary}
          modifiers={modifiers}
          onChangeModifiers={handleChangeModifiers}
          onSwitchToDesk={() => handleChangeMenuStyle('desk')}
          onCreateNew={() => setView('CREATE')}
          onOpenGuide={() => setView('GUIDE')}
          onOpenPenStudio={() => setView('PEN_STUDIO')}
          onPlayLevel={(lvl) => void openLevelFor(lvl, 'play')}
          onEditLevel={(lvl) => void openLevelFor(lvl, 'edit')}
          onUpdateLevel={handleSaveLevelFromLibrary}
          onDuplicateLevel={(id) => void handleDuplicate(id)}
          onExportLevel={(id) => void handleExportLevel(id)}
          onExportAllLevels={handleExportAll}
          onImportFile={handleImportFile}
          onDeleteLevel={(id) => void handleDelete(id)}
          onClearAllLevels={() => void handleClearAllLevels()}
        />
      )}

      {view === 'PEN_STUDIO' && (
        <PenStudio
          variant="page"
          penConfig={modifiers.penConfig}
          inkTrailMode={modifiers.inkTrailMode}
          onChangePenConfig={(penConfig) =>
            handleChangeModifiers({ ...modifiers, penConfig })
          }
          onChangeInkTrailMode={(inkTrailMode) =>
            handleChangeModifiers({ ...modifiers, inkTrailMode })
          }
          onClose={() => setView('LIBRARY')}
        />
      )}

      {view === 'CREATE' && (
        <CreateLevelView
          onCancel={() => setView('LIBRARY')}
          onCreated={handleCreatedLevel}
        />
      )}

      {view === 'GUIDE' && (
        <GuideView
          onCreateNew={() => setView('CREATE')}
          onBack={() => setView('LIBRARY')}
        />
      )}

      {view === 'RESULTS' && lastResult && activeSession && (
        <ResultsView
          result={lastResult}
          onRetry={() => setView('PLAYING')}
          onEdit={() =>
            setView(
              activeSession.level.mode === 'directions'
                ? 'EDITOR_DIRECTIONS'
                : 'EDITOR_DRAW'
            )
          }
          onExport={() => void handleExportLevel(activeSession.level.id, activeSession.level)}
          onBackToLibrary={() => setView('LIBRARY')}
        />
      )}

      <BottomNav
        currentView={view}
        onNavigate={(next) => {
          setLoadError(null);
          setView(next);
        }}
      />
      <OfflineIndicator />
    </div>
  );
}
