import { useCallback, useEffect, useState } from 'react';
import { store, useAppState } from '@/state/store';
import type { WorkspaceController } from '@/workspace/WorkspaceController';
import { MenuBar } from '@/ui/MenuBar';
import {
  ArrangeToolbar,
  LeftToolbar,
  MainToolbar,
  ModesToolbar,
  NumericToolbar,
  TextToolbar,
} from '@/ui/Toolbars';
import { Workspace } from '@/ui/Workspace';
import { RightDock } from '@/ui/panels/RightDock';
import { StatusBar } from '@/ui/StatusBar';
import { Modal, NumberField, OriginSelect, UnitsContext, WorkspaceContext } from '@/ui/common';
import { PreviewDialog } from '@/ui/PreviewDialog';
import { UpdateBanner, UpdateDialog } from '@/ui/UpdateDialog';
import { SerialPortDialog } from '@/ui/SerialPortDialog';
import { DiscardChangesDialog } from '@/ui/DiscardChangesDialog';
import { RecoveryDialog } from '@/ui/RecoveryDialog';
import { HomeScreen } from '@/ui/HomeScreen';
import { WelcomeScreen } from '@/ui/welcome/WelcomeScreen';
import { WelcomeSettings } from '@/ui/welcome/WelcomeSettings';
import { WELCOME_SELECTOR } from '@/core/overlay';
import {
  WELCOME_EVENT,
  initialWelcome,
  welcomeSupported,
  type WelcomeStart,
} from '@/state/profile';
import { LightBurnImportDialog } from '@/ui/LightBurnImportDialog';
import { checkForUpdates } from '@/state/updateStore';
import {
  LIGHTBURN_IMPORT_EVENT,
  LIGHTBURN_PREVIEW_EVENT,
  startLightBurnConfigImport,
  type LightBurnPreviewDetail,
} from '@/state/lightburnImport';
import type { ImportPreview } from '@/io/lightburnConfig/types';
import {
  DEVICES_UPDATED_EVENT,
  loadDeviceLibrary,
  type StoredDevice,
} from '@/state/deviceLibrary';
import { activateStoredDevice } from '@/io/lightburnConfig/apply';
import { loadMachineSettings } from '@/state/machineSettingsStore';
import { confirmLeaveToHome } from '@/state/homeNavigation';
import { DISCARD_CONFIRM_EVENT } from '@/state/discardGuard';
import { AutosaveScheduler } from '@/state/autosave';
import { refreshRecentFiles } from '@/state/recentStore';
import { machine, useMachineSelector } from '@/serial/machine';
import { isTextEntryTarget, resolveJogKey } from '@/serial/jog';
import type { JobPlan } from '@/gcode/types';

export default function App() {
  const state = useAppState();
  const [controller, setController] = useState<WorkspaceController | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deviceOpen, setDeviceOpen] = useState(false);
  const [layoutKey, setLayoutKey] = useState(0);
  const [previewPlan, setPreviewPlan] = useState<JobPlan | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [homeOpen, setHomeOpen] = useState(true);
  const [welcome, setWelcome] = useState<WelcomeStart | null>(initialWelcome);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [lightburnPreview, setLightburnPreview] = useState<ImportPreview | null>(null);
  const [recovery, setRecovery] = useState<OpenBurnAutosaveRecord | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const machineConnected = useMachineSelector((s) => s.connected);
  const machineName = useMachineSelector((s) => s.transportName);

  useEffect(() => {
    const onSettings = () => setSettingsOpen(true);
    const onDevice = () => setDeviceOpen(true);
    const onReset = () => setLayoutKey((k) => k + 1);
    const onLightBurnImport = () => {
      void startLightBurnConfigImport().then((preview) => {
        if (preview) setLightburnPreview(preview);
      });
    };
    const onLightBurnPreview = (event: Event) => {
      const detail = (event as CustomEvent<LightBurnPreviewDetail>).detail;
      if (detail?.preview) setLightburnPreview(detail.preview);
    };
    window.addEventListener('openburn:settings', onSettings);
    window.addEventListener('openburn:device-settings', onDevice);
    window.addEventListener('openburn:reset-layout', onReset);
    window.addEventListener(LIGHTBURN_IMPORT_EVENT, onLightBurnImport);
    window.addEventListener(LIGHTBURN_PREVIEW_EVENT, onLightBurnPreview);
    return () => {
      window.removeEventListener('openburn:settings', onSettings);
      window.removeEventListener('openburn:device-settings', onDevice);
      window.removeEventListener('openburn:reset-layout', onReset);
      window.removeEventListener(LIGHTBURN_IMPORT_EVENT, onLightBurnImport);
      window.removeEventListener(LIGHTBURN_PREVIEW_EVENT, onLightBurnPreview);
    };
  }, []);

  useEffect(() => {
    const onCheckUpdates = () => {
      setUpdateOpen(true);
      void checkForUpdates(true);
    };
    const onOpenDialog = () => setUpdateOpen(true);
    window.addEventListener('openburn:check-updates', onCheckUpdates);
    window.addEventListener('openburn:update-dialog-open', onOpenDialog);
    return () => {
      window.removeEventListener('openburn:check-updates', onCheckUpdates);
      window.removeEventListener('openburn:update-dialog-open', onOpenDialog);
    };
  }, []);

  useEffect(() => {
    const onPreview = () => {
      if (!controller) return;
      controller.setStatus('Generating toolpath preview…');
      window.setTimeout(async () => {
        try {
          const plan = await controller.generateJob(false);
          setPreviewPlan(plan);
          controller.setStatus(
            plan.warnings.length
              ? `Preview ready — ${plan.warnings.length} warning(s)`
              : `Preview ready — ${plan.lineCount} GCode lines`,
          );
        } catch (err) {
          controller.setStatus(`Preview failed: ${(err as Error).message}`);
        }
      }, 40);
    };
    window.addEventListener('openburn:preview', onPreview);
    return () => window.removeEventListener('openburn:preview', onPreview);
  }, [controller]);

  useEffect(() => {
    const onConfirm = () => setDiscardOpen(true);
    window.addEventListener(DISCARD_CONFIRM_EVENT, onConfirm);
    return () => window.removeEventListener(DISCARD_CONFIRM_EVENT, onConfirm);
  }, []);

  useEffect(() => {
    void refreshRecentFiles();
    const api = window.openburn?.autosave;
    if (!api) return;
    let cancelled = false;
    api
      .read()
      .then((record) => {
        if (cancelled) return;
        if (record) setRecovery(record);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onWelcome = (event: Event) => setWelcome((event as CustomEvent<WelcomeStart>).detail);
    window.addEventListener(WELCOME_EVENT, onWelcome);
    return () => window.removeEventListener(WELCOME_EVENT, onWelcome);
  }, []);
  const closeWelcome = useCallback(() => setWelcome(null), []);

  useEffect(() => {
    const onHome = () => {
      void confirmLeaveToHome().then((ok) => {
        if (ok) {
          setHomeError(null);
          setHomeOpen(true);
        }
      });
    };
    window.addEventListener('openburn:home', onHome);
    return () => window.removeEventListener('openburn:home', onHome);
  }, []);

  // Persist a draft of unsaved work so an unexpected exit can be recovered.
  useEffect(() => {
    const api = window.openburn?.autosave;
    if (!controller || !api) return;

    const scheduler = new AutosaveScheduler(async () => {
      const s = store.getState();
      if (!s.dirty) return;
      await api.write({ document: controller.snapshotDocument(), filePath: s.filePath });
    });

    let wasDirty = store.getState().dirty;
    const unsubscribe = store.subscribe(() => {
      const s = store.getState();
      if (s.dirty !== wasDirty) {
        wasDirty = s.dirty;
        if (s.dirty) {
          scheduler.notify();
        } else {
          scheduler.cancel();
          void api.clear();
        }
        return;
      }
      if (s.dirty) scheduler.notify();
    });

    const flush = () => scheduler.flush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') scheduler.flush();
    };
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      scheduler.dispose();
    };
  }, [controller]);

  const recoverDraft = async () => {
    if (!recovery || !controller) return;
    setRecoveryBusy(true);
    try {
      const ok = await controller.applyRecoveredDocument(
        recovery.document,
        recovery.filePath,
      );
      if (ok) {
        setRecovery(null);
        setHomeOpen(false);
      }
    } finally {
      setRecoveryBusy(false);
    }
  };

  const discardDraft = async () => {
    await window.openburn?.autosave.clear();
    setRecovery(null);
  };

  const openStored = async (
    project: { name: string; document: unknown; filePath: string | null },
    source: 'drive' | 'device',
  ) => {
    if (!controller) return;
    setHomeError(null);
    const ok = await controller.openSyncedDocument(project.document, source);
    if (!ok) {
      setHomeError(`Could not open ${project.name}.`);
      return;
    }
    if (project.filePath) store.setState({ filePath: project.filePath });
    setHomeOpen(false);
  };

  useEffect(() => {
    if (homeOpen) {
      document.title = 'SunBurn';
      return;
    }
    document.title = `${state.doc.meta.name || 'Untitled'}${state.dirty ? ' *' : ''} — SunBurn`;
  }, [homeOpen, state.doc.meta.name, state.dirty]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector(`[data-home-screen], ${WELCOME_SELECTOR}`)) return;
      const dialogOpen = !!document.querySelector('.dialog-backdrop');
      const current = store.getState();
      const result = resolveJogKey(event.key, current.jog, {
        zAxisEnabled: current.device.zAxisEnabled,
        zSpeedMmPerMin: current.device.zFeedRate,
        modifiers: event,
        textEntry: isTextEntryTarget(event.target),
        dialogOpen,
        connected: machine.getState().connected,
      });
      if (result.type === 'ignore') return;
      event.preventDefault();
      event.stopPropagation();
      if (result.type === 'z-disabled') {
        store.setState({
          statusText: 'Z axis is off. Turn it on in Settings to jog focus with Page Up and Page Down.',
        });
        return;
      }
      const { dx, dy, dz, feed, axis } = result.move;
      machine.jog(dx, dy, feed, dz);
      const amount = axis === 'x' ? dx : axis === 'y' ? dy : dz;
      store.setState({
        statusText: `Jog ${axis.toUpperCase()} ${amount > 0 ? '+' : ''}${amount} mm at ${feed} mm/min`,
      });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    // In the browser the native prompt is useful; in Electron it would cancel
    // the close without asking, so unsaved work is recovered from the autosave
    // draft instead (see RecoveryDialog).
    if (import.meta.env.DEV || window.openburn?.isElectron) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (store.getState().dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  return (
    <WorkspaceContext.Provider value={controller}>
      <UnitsContext.Provider value={state.doc.units}>
        <div className="app" aria-hidden={homeOpen || undefined}>
          <MenuBar />
          <div className="toolbar-top">
            <MainToolbar />
            <ArrangeToolbar />
            <NumericToolbar />
            <TextToolbar />
            <ModesToolbar />
          </div>
          <UpdateBanner onOpen={() => setUpdateOpen(true)} />
          <div className="body">
            <LeftToolbar />
            <Workspace onReady={setController} />
            <RightDock key={layoutKey} />
          </div>
          <StatusBar />
        </div>

        <SerialPortDialog />
        {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
        {deviceOpen && <DeviceSettingsDialog onClose={() => setDeviceOpen(false)} />}
        {lightburnPreview && (
          <LightBurnImportDialog
            preview={lightburnPreview}
            onClose={() => setLightburnPreview(null)}
            onImported={(summary) => {
              store.setState({ statusText: summary || 'LightBurn configuration imported' });
            }}
          />
        )}
        {updateOpen && <UpdateDialog onClose={() => setUpdateOpen(false)} />}
        {homeOpen && (
          <HomeScreen
            // Start over once unlocked: Drive may have just been connected.
            key={welcome ? 'locked' : 'open'}
            locked={!!welcome}
            ready={!!controller}
            error={homeError}
            onNew={() => {
              if (!controller) return;
              controller.newDocument();
              setHomeError(null);
              setHomeOpen(false);
            }}
            onOpenFile={() => {
              if (!controller) return;
              const before = store.getState().statusText;
              setHomeError(null);
              // openDocument opens the file input before its first await, so
              // this has to stay synchronous with the tap.
              void controller.openDocument().then((opened) => {
                if (opened) {
                  setHomeOpen(false);
                  return;
                }
                const after = store.getState().statusText;
                if (after !== before) setHomeError(after);
              });
            }}
            onImportLightBurn={() => {
              // The picker must open in the same tap as the button.
              void startLightBurnConfigImport().then((preview) => {
                if (preview) setLightburnPreview(preview);
              });
            }}
            onOpenLocal={(project) => void openStored(project, 'device')}
            onOpenDrive={(project) => void openStored(project, 'drive')}
          />
        )}
        {recovery && (
          <RecoveryDialog
            record={recovery}
            busy={recoveryBusy}
            onRecover={() => void recoverDraft()}
            onDiscard={() => void discardDraft()}
          />
        )}
        {welcome && <WelcomeScreen key={welcome} start={welcome} onDone={closeWelcome} />}
        {discardOpen && <DiscardChangesDialog onClose={() => setDiscardOpen(false)} />}
        {previewPlan && (
          <PreviewDialog
            plan={previewPlan}
            bed={{ width: state.doc.bed.width, height: state.doc.bed.height }}
            canSend={machineConnected}
            connectedName={machineName}
            onClose={() => setPreviewPlan(null)}
            onSend={(plan) => {
              machine.startPlan(plan, 'job');
              setPreviewPlan(null);
            }}
          />
        )}
      </UnitsContext.Provider>
    </WorkspaceContext.Provider>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const state = useAppState();
  const units = state.doc.units;

  return (
    <Modal
      title="Settings"
      onClose={onClose}
      width={420}
      footer={
        <button className="btn primary" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="field-row" style={{ marginBottom: 10 }}>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void startLightBurnConfigImport().then((preview) => {
              if (preview) {
                window.dispatchEvent(new CustomEvent(LIGHTBURN_PREVIEW_EVENT, { detail: { preview } }));
              }
            });
          }}
        >
          Import LightBurn Config…
        </button>
      </div>
      <h4 style={{ margin: '0 0 8px' }}>General</h4>
      <div className="field-row">
        <span className="field-label">Units</span>
        <select
          className="input"
          value={units}
          onChange={(e) => store.setUnits(e.target.value as 'mm' | 'in')}
        >
          <option value="mm">Millimeters</option>
          <option value="in">Inches</option>
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">Grid</span>
        <NumberField
          value={state.gridSize}
          onChange={(v) => store.setWorkspace(v, state.showGrid)}
          units={units}
        />
        <span className="hint">{units}</span>
      </div>
      <div className="field-row">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={state.showGrid}
            onChange={(e) => store.setWorkspace(state.gridSize, e.target.checked)}
          />
          Show grid
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={state.snapSettings.enabled && state.snapSettings.grid}
            onChange={(e) =>
              store.setSnapSettings({ enabled: e.target.checked || state.snapSettings.enabled, grid: e.target.checked })
            }
          />
          Snap to grid
        </label>
      </div>

      {welcomeSupported() && <WelcomeSettings onLeave={onClose} />}

      <h4 style={{ margin: '14px 0 8px' }}>Jog</h4>
      <div className="field-row">
        <span className="field-label">Distance</span>
        <NumberField
          value={state.jog.distanceMm}
          onChange={(v) => store.setJogSettings({ distanceMm: v })}
          units={units}
        />
        <span className="hint">{units}</span>
      </div>
      <div className="field-row">
        <span className="field-label">Speed</span>
        <input
          className="input narrow"
          type="number"
          min={1}
          step={100}
          value={state.jog.speedMmPerMin}
          onChange={(e) => {
            const value = Number(e.target.value);
            if (Number.isFinite(value) && value > 0) store.setJogSettings({ speedMmPerMin: value });
          }}
        />
        <span className="hint">mm/min</span>
      </div>
      <p className="hint">
        Arrow keys jog X and Y while a machine or the simulator is connected. Page Up and Page Down
        jog Z when the Z axis is on, at the Z feed below. Hold Shift for ten times the distance.
        Typing in a text field does not jog. Alt+arrows still nudge selected artwork.
      </p>

      <h4 style={{ margin: '14px 0 8px' }}>Workspace</h4>
      <div className="field-row">
        <span className="field-label">Width</span>
        <NumberField
          value={state.doc.bed.width}
          onChange={(v) => store.setBed(v, state.doc.bed.height)}
          units={units}
        />
        <span className="field-label">Height</span>
        <NumberField
          value={state.doc.bed.height}
          onChange={(v) => store.setBed(state.doc.bed.width, v)}
          units={units}
        />
      </div>

      <h4 style={{ margin: '14px 0 8px' }}>Machine (GRBL)</h4>
      <div className="field-row">
        <span className="field-label">Baud</span>
        <select
          className="input"
          value={state.device.baudRate}
          onChange={(e) => store.updateDevice({ baudRate: Number(e.target.value) })}
        >
          {[9600, 19200, 38400, 57600, 115200, 230400, 250000].map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">Firmware</span>
        <select
          className="input"
          value={state.device.firmware}
          onChange={(e) =>
            store.updateDevice({ firmware: e.target.value as 'auto' | 'grbl' | 'xtool' })
          }
        >
          <option value="auto">Auto-detect</option>
          <option value="grbl">GRBL</option>
          <option value="xtool">xTool (D1 and similar)</option>
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">Max S</span>
        <input
          className="input narrow"
          type="number"
          min={1}
          value={state.device.maxS}
          onChange={(e) => store.updateDevice({ maxS: Number(e.target.value) || 1000 })}
        />
        <span className="field-label">Rapid</span>
        <input
          className="input narrow"
          type="number"
          min={100}
          step={100}
          value={state.device.rapidRate}
          title="Rapid rate (mm/min)"
          onChange={(e) => store.updateDevice({ rapidRate: Number(e.target.value) || 3000 })}
        />
        <span className="hint">mm/min</span>
      </div>
      <div className="field-row">
        <span className="field-label">Laser</span>
        <select
          className="input"
          value={state.device.laserMode}
          onChange={(e) => store.updateDevice({ laserMode: e.target.value as 'M3' | 'M4' })}
        >
          <option value="M3">M3 constant power</option>
          <option value="M4">M4 dynamic power</option>
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">Origin</span>
        <OriginSelect
          value={state.device.origin}
          onChange={(origin) => store.updateDevice({ origin })}
        />
      </div>
      <label className="checkbox" style={{ marginTop: 6 }}>
        <input
          type="checkbox"
          checked={state.device.homeBeforeJob}
          onChange={(e) => store.updateDevice({ homeBeforeJob: e.target.checked })}
        />
        Home before each job ($H)
      </label>
      <label className="checkbox" style={{ marginTop: 6 }}>
        <input
          type="checkbox"
          checked={state.device.optimizeTravel !== false}
          onChange={(e) => store.updateDevice({ optimizeTravel: e.target.checked })}
        />
        Enable cut planner (see Optimization Settings in the Laser panel)
      </label>
      <div className="field-row" style={{ marginTop: 6 }}>
        <span className="field-label">Air assist</span>
        <select
          className="input"
          value={state.device.airAssistCommand}
          onChange={(e) =>
            store.updateDevice({ airAssistCommand: e.target.value as 'M7' | 'M8' })
          }
        >
          <option value="M8">M8 (flood coolant)</option>
          <option value="M7">M7 (mist coolant)</option>
        </select>
      </div>
      <label className="checkbox" style={{ marginTop: 6 }}>
        <input
          type="checkbox"
          checked={state.device.zAxisEnabled}
          onChange={(e) => store.updateDevice({ zAxisEnabled: e.target.checked })}
        />
        Z axis installed (focus test &amp; per-object Z)
      </label>
      {state.device.zAxisEnabled && (
        <div className="field-row" style={{ marginTop: 6 }}>
          <span className="field-label">Z feed</span>
          <input
            className="input narrow"
            type="number"
            min={10}
            step={10}
            value={state.device.zFeedRate}
            onChange={(e) => store.updateDevice({ zFeedRate: Number(e.target.value) || 300 })}
          />
          <span className="hint">mm/min</span>
        </div>
      )}

      <p className="hint" style={{ marginTop: 12 }}>
        Device-specific settings (firmware, homing, laser power limits) are configured in Device
        Settings and become editable once a laser is connected in Phase 2.
      </p>
    </Modal>
  );
}

function DeviceSettingsDialog({ onClose }: { onClose: () => void }) {
  const state = useAppState();
  const units = state.doc.units;
  const [library, setLibrary] = useState(() => loadDeviceLibrary());
  const [machineFiles, setMachineFiles] = useState(() => loadMachineSettings());

  useEffect(() => {
    const reload = () => {
      setLibrary(loadDeviceLibrary());
      setMachineFiles(loadMachineSettings());
    };
    window.addEventListener(DEVICES_UPDATED_EVENT, reload);
    window.addEventListener('sunburn:machine-settings-updated', reload);
    return () => {
      window.removeEventListener(DEVICES_UPDATED_EVENT, reload);
      window.removeEventListener('sunburn:machine-settings-updated', reload);
    };
  }, []);

  const active = library.devices.find((d) => d.id === library.activeId) ?? null;

  return (
    <Modal
      title="Device Settings"
      onClose={onClose}
      width={460}
      footer={
        <button className="btn primary" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="field-row" style={{ marginBottom: 10 }}>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void startLightBurnConfigImport().then((preview) => {
              if (preview) {
                window.dispatchEvent(new CustomEvent(LIGHTBURN_PREVIEW_EVENT, { detail: { preview } }));
              }
            });
          }}
        >
          Import LightBurn Config…
        </button>
      </div>
      {library.devices.length > 0 && (
        <div className="field-row">
          <span className="field-label">Device</span>
          <select
            className="input"
            value={library.activeId ?? ''}
            onChange={(e) => {
              const device = library.devices.find((d) => d.id === e.target.value);
              if (!device) return;
              activateStoredDevice(device);
              setLibrary(loadDeviceLibrary());
            }}
          >
            {library.devices.map((device: StoredDevice) => (
              <option key={device.id} value={device.id}>
                {device.name} ({device.controller}, {device.width}×{device.height} mm)
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field-row">
        <span className="field-label">Name</span>
        <input
          className="input"
          value={state.device.name}
          onChange={(e) => store.updateDevice({ name: e.target.value })}
        />
      </div>
      <div className="field-row">
        <span className="field-label">Type</span>
        <select className="input" value="grbl" disabled>
          <option value="grbl">GRBL (GCode)</option>
        </select>
      </div>
      {active && !active.liveControl && (
        <p className="hint">
          {active.name} uses a {active.controller} controller. The name and bed size are saved. Live
          laser control currently supports GRBL.
        </p>
      )}
      <h4 style={{ margin: '12px 0 8px' }}>Work area</h4>
      <div className="field-row">
        <span className="field-label">X</span>
        <NumberField
          value={state.doc.bed.width}
          onChange={(v) => store.setBed(v, state.doc.bed.height)}
          units={units}
        />
        <span className="field-label">Y</span>
        <NumberField
          value={state.doc.bed.height}
          onChange={(v) => store.setBed(state.doc.bed.width, v)}
          units={units}
        />
      </div>
      <label className="checkbox" style={{ marginTop: 8 }}>
        <input
          type="checkbox"
          checked={state.doc.bed.showOutline}
          onChange={(e) =>
            store.setState({
              doc: { ...state.doc, bed: { ...state.doc.bed, showOutline: e.target.checked } },
            })
          }
        />
        Show bed outline
      </label>
      {(state.device.startGCode || state.device.endGCode) && (
        <>
          <h4 style={{ margin: '12px 0 8px' }}>Imported GCode</h4>
          {state.device.startGCode && (
            <p className="hint">Start GCode: {state.device.startGCode}</p>
          )}
          {state.device.endGCode && <p className="hint">End GCode: {state.device.endGCode}</p>}
        </>
      )}
      {machineFiles.length > 0 && (
        <>
          <h4 style={{ margin: '12px 0 8px' }}>Imported machine settings</h4>
          {machineFiles.map((file) => (
            <p key={file.id} className="hint">
              {file.name}
              {file.maxS !== undefined ? ` · $30 = ${file.maxS}` : ''}
              {file.bedWidth !== undefined && file.bedHeight !== undefined
                ? ` · $130/$131 = ${file.bedWidth} × ${file.bedHeight} mm`
                : ''}
            </p>
          ))}
        </>
      )}
      <p className="hint" style={{ marginTop: 12 }}>
        Serial communication uses the Web Serial API. In the desktop build, Connect in the Laser
        panel lists the available ports; the simulator lets you try job streaming without hardware.
      </p>
    </Modal>
  );
}
