import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_POLITICIAN_ID,
  getPolitician,
  type ClassId,
} from "./data/roster";
import type { PoliticianLoadout } from "./game/types";
import { loadSettings, saveSettings, type GameSettings } from "./state/settings";
import { Arena } from "./ui/Arena";
import { LoadoutScreen } from "./ui/LoadoutScreen";
import { PauseMenu } from "./ui/PauseMenu";

type Screen = "loadout" | "arena";

const WIPE_MS = 470;

export default function App() {
  const [politicianId, setPoliticianId] = useState<string>(DEFAULT_POLITICIAN_ID);
  const [classId, setClassId] = useState<ClassId>(
    () => getPolitician(DEFAULT_POLITICIAN_ID).defaultClass,
  );
  const [screen, setScreen] = useState<Screen>("loadout");
  const [deploying, setDeploying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const wipeTimer = useRef<number | null>(null);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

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

  const handlePauseRequest = useCallback(() => setPaused(true), []);
  const handleResume = useCallback(() => setPaused(false), []);
  const handleQuit = useCallback(() => {
    setPaused(false);
    setScreen("loadout");
  }, []);

  const loadout: PoliticianLoadout = useMemo(
    () => ({ politician: getPolitician(politicianId), classId }),
    [politicianId, classId],
  );

  return (
    <div className="app">
      {screen === "loadout" ? (
        <LoadoutScreen
          politicianId={politicianId}
          classId={classId}
          onSelectPolitician={handleSelectPolitician}
          onSelectClass={setClassId}
          onDeploy={handleDeploy}
          deploying={deploying}
        />
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}
