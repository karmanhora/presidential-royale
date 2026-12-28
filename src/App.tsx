import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_POLITICIAN_ID,
  getPolitician,
  type ClassId,
} from "./data/roster";
import { applyAudioSettings, playSfx, unlockAudio } from "./game/audio/audio";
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

export default function App() {
  const [politicianId, setPoliticianId] = useState<string>(DEFAULT_POLITICIAN_ID);
  const [classId, setClassId] = useState<ClassId>(
    () => getPolitician(DEFAULT_POLITICIAN_ID).defaultClass,
  );
  // Loadout choices: primary weapon (slot 1) and melee skin. Both are session-only like the class.
  const [primary, setPrimary] = useState<WeaponId>(DEFAULT_PRIMARY);
  const [melee, setMelee] = useState<MeleeSkinId>(DEFAULT_MELEE);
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

  // Warm the arena chunk after the loadout screen settles, without blocking first paint.
  useEffect(() => {
    if (screen !== "loadout") return;
    const warm = () => {
      void loadArena();
    };
    const timer = window.setTimeout(warm, 900);
    return () => window.clearTimeout(timer);
  }, [screen]);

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

  const handleDeploy = useCallback(() => {
    if (deploying) return;
    // The Deploy click is the user gesture that unlocks the single AudioContext.
    unlockAudio();
    playSfx("uiDeploy");
    void loadArena();
    pausedRef.current = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPaused(false);
      setScreen("arena");
      return;
    }
    setDeploying(true);
    wipeTimer.current = window.setTimeout(() => {
      wipeTimer.current = null;
      setDeploying(false);
      setPaused(false);
      setScreen("arena");
    }, WIPE_MS);
  }, [deploying]);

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

  return (
    <div className="app">
      {screen === "loadout" ? (
        <LoadoutScreen
          politicianId={politicianId}
          classId={classId}
          primary={primary}
          melee={melee}
          onSelectPolitician={handleSelectPolitician}
          onSelectClass={setClassId}
          onSelectPrimary={setPrimary}
          onSelectMelee={setMelee}
          onDeploy={handleDeploy}
          deploying={deploying}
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
                <p className="deploy-wipe-title">Maple Heights</p>
              </div>
            </div>
          }
        >
          <Arena
            loadout={loadout}
            settings={settings}
            paused={paused}
            onPauseRequest={handlePauseRequest}
          />
          <PauseMenu
            open={paused}
            team={loadout.politician.team}
            settings={settings}
            onResume={handleResume}
            onQuit={handleQuit}
            onSettingsChange={setSettings}
          />
        </Suspense>
      )}
    </div>
  );
}
