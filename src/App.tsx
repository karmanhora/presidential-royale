import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_POLITICIAN_ID,
  getPolitician,
  type ClassId,
} from "./data/roster";
import { applyAudioSettings, playSfx, unlockAudio } from "./game/audio/audio";
import { mapOption } from "./game/maps/options";
import type { GameMap, MapId } from "./game/maps/types";
import type { PoliticianLoadout } from "./game/types";
import {
  DEFAULT_MELEE,
  DEFAULT_PRIMARY,
  type MeleeSkinId,
  type WeaponId,
} from "./game/weapons";
import { loadSettings, saveSettings, type GameSettings } from "./state/settings";
import { LoadoutScreen } from "./ui/LoadoutScreen";
import { PauseMenu } from "./ui/PauseMenu";

type Screen = "loadout" | "arena";

const WIPE_MS = 470;

// The arena pulls in Three.js and the game engine, so it loads as its own chunk.
// Start fetching as soon as Deploy is pressed (or during idle on the loadout screen)
// so the wipe covers the download.
const loadArena = () => import("./ui/Arena");
const Arena = lazy(() => loadArena().then((module) => ({ default: module.Arena })));
// Map data (and the GLB map loaders) also stays out of the entry chunk.
const loadArenaMap = (id: MapId): Promise<GameMap> =>
  import("./game/maps").then((module) => module.loadMap(id));

export default function App() {
  const [politicianId, setPoliticianId] = useState<string>(DEFAULT_POLITICIAN_ID);
  const [classId, setClassId] = useState<ClassId>(
    () => getPolitician(DEFAULT_POLITICIAN_ID).defaultClass,
  );
  // Loadout choices: primary weapon (slot 1) and melee skin. Both are session-only like the class.
  const [primary, setPrimary] = useState<WeaponId>(DEFAULT_PRIMARY);
  const [melee, setMelee] = useState<MeleeSkinId>(DEFAULT_MELEE);
  // Loadout map: Maple Heights (default), Capitol Hill Plaza or Redacted Island.
  const [mapId, setMapId] = useState<MapId>("maple-heights");
  const [activeMap, setActiveMap] = useState<GameMap | null>(null);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>("loadout");
  const [deploying, setDeploying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const wipeTimer = useRef<number | null>(null);
  const pausedRef = useRef(false);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // The master gain follows the saved volume and mute toggle everywhere, loadout included.
  useEffect(() => {
    applyAudioSettings(settings.volume, settings.muted);
  }, [settings.volume, settings.muted]);

  // Warm the arena chunk and the selected map's GLBs after the loadout screen settles,
  // without blocking first paint. The GLB arenas start sooner because they fetch model files.
  useEffect(() => {
    if (screen !== "loadout") return;
    const warm = () => {
      void loadArena();
      void loadArenaMap(mapId).catch(() => undefined);
    };
    const timer = window.setTimeout(warm, mapId === "maple-heights" ? 900 : 200);
    return () => window.clearTimeout(timer);
  }, [screen, mapId]);

  useEffect(
    () => () => {
      if (wipeTimer.current !== null) window.clearTimeout(wipeTimer.current);
    },
    [],
  );

  const handleSelectPolitician = useCallback((id: string) => {
    setPoliticianId(id);
    setClassId(getPolitician(id).defaultClass);
  }, []);

  const handleSelectMap = useCallback(
    (id: MapId) => {
      // The picker is locked while the deploy wipe is up: the map being loaded must not change.
      if (deploying) return;
      setMapId(id);
      setDeployError(null);
      // Start fetching the map as soon as it is picked so Deploy does not wait.
      void loadArenaMap(id).catch(() => undefined);
    },
    [deploying],
  );

  const handleDeploy = useCallback(() => {
    if (deploying) return;
    // The Deploy click is the user gesture that unlocks the single AudioContext.
    unlockAudio();
    playSfx("uiDeploy");
    pausedRef.current = false;
    setDeployError(null);
    void loadArena();
    const mapPromise = loadArenaMap(mapId);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      void mapPromise.then(
        (loaded) => {
          setActiveMap(loaded);
          setPaused(false);
          setScreen("arena");
        },
        () => {
          setDeployError("Could not load the map. Check your connection and press Deploy again.");
        },
      );
      return;
    }
    setDeploying(true);
    const started = performance.now();
    // Keep the wipe up until the map (GLB fetch and parse) and the arena chunk are ready.
    void mapPromise.then(
      (loaded) => {
        const wait = Math.max(0, WIPE_MS - (performance.now() - started));
        wipeTimer.current = window.setTimeout(() => {
          wipeTimer.current = null;
          setActiveMap(loaded);
          setDeploying(false);
          setPaused(false);
          setScreen("arena");
        }, wait);
      },
      () => {
        setDeploying(false);
        setDeployError("Could not load the map. Check your connection and press Deploy again.");
      },
    );
  }, [deploying, mapId]);

  const handlePauseRequest = useCallback(() => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    setPaused(true);
    playSfx("uiPauseOpen");
  }, []);
  const handleResume = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
    playSfx("uiPauseClose");
  }, []);
  const handleQuit = useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
    setScreen("loadout");
  }, []);

  const loadout: PoliticianLoadout = useMemo(
    () => ({ politician: getPolitician(politicianId), classId, primary, melee }),
    [politicianId, classId, primary, melee],
  );
  const selectedMap = mapOption(mapId);
  // Pause text always follows the arena the engine actually loaded, not the picker.
  const activeOption = activeMap ? mapOption(activeMap.id) : selectedMap;

  return (
    <div className="app">
      {screen === "loadout" ? (
        <LoadoutScreen
          politicianId={politicianId}
          classId={classId}
          primary={primary}
          melee={melee}
          mapId={mapId}
          onSelectPolitician={handleSelectPolitician}
          onSelectClass={setClassId}
          onSelectPrimary={setPrimary}
          onSelectMelee={setMelee}
          onSelectMap={handleSelectMap}
          onDeploy={handleDeploy}
          deploying={deploying}
          deployError={deployError}
        />
      ) : (
        <Suspense
          fallback={
            <div
              className={`deploy-wipe arena-loading team-${loadout.politician.team}`}
              role="status"
              aria-live="polite"
            >
              <div className="deploy-wipe-inner">
                <p className="deploy-wipe-kicker">PRESIDENTIAL ROYALE</p>
                <p className="deploy-wipe-title">{selectedMap.name}</p>
              </div>
            </div>
          }
        >
          {activeMap && (
            <>
              <Arena
                loadout={loadout}
                map={activeMap}
                settings={settings}
                paused={paused}
                onPauseRequest={handlePauseRequest}
              />
              <PauseMenu
                open={paused}
                team={loadout.politician.team}
                mapName={activeMap.name}
                howtoIntro={activeOption.howtoIntro}
                padNames={activeOption.padNames}
                settings={settings}
                onResume={handleResume}
                onQuit={handleQuit}
                onSettingsChange={setSettings}
              />
            </>
          )}
        </Suspense>
      )}
    </div>
  );
}
