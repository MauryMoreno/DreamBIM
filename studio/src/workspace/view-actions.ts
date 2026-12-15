import type * as THREE from 'three';
import type { ColorBy, CostsMode } from '../costs/types';
import { sizeFor } from '../photoreal/byteplus';
import { cameraMoved } from '../photoreal/camera';
import { startRenderOverlay } from '../photoreal/overlay';
import { openRenderPanel } from '../photoreal/panel';
import { loadRenderPrefs, saveRenderPrefs } from '../photoreal/prefs';
import { presetById, promptFor } from '../photoreal/presets';
import { renderTransport } from '../photoreal/transport';
import { pngSize, scaleDataUrl } from '../platform/image-size';
import type { MaterialsMode } from '../materials/mode';
import type { ViewAction } from '../ribbon/definition';
import type { FutureStyle, ScheduleMode } from '../schedule/mode';
import { toast } from '../shell/toast';
import type { Toggle } from './constants';
import type { WorkspaceContext } from './context';
import { isLevelsStyle, saveLevelsStyle } from './levelmarks-geom';
import type { FloorController } from './tools/floor-sketch';
import type { WallController } from './tools/wall';
import type { ViewsController } from './views';

/** The modes whose commands the ribbon actions call (null when the mode was not provided). */
export interface ViewActionModes {
  materials: MaterialsMode | null;
  costs: CostsMode | null;
  schedule: ScheduleMode | null;
}

export interface ViewActionsDeps {
  views: ViewsController;
  wall: WallController;
  floor: FloorController;
  setToggle(t: Toggle, on: boolean): void;
  modes(): ViewActionModes;
}

export type ViewActionHandler = (pressed: boolean, value?: string) => void;

export interface ViewActionsController {
  readonly actions: Record<ViewAction, ViewActionHandler>;
  action(a: ViewAction, pressed: boolean, value?: string): void;
  toggleWalk(): void;
  /** Takes off with the drone, or lands it (back to the orbit). */
  toggleDrone(): void;
  /** Enters the walk standing on a floor point (the pegman drop). */
  walkAt(at: THREE.Vector3): void;
  syncCostsRibbon(): void;
  scheduleFuture(): FutureStyle;
}

export function createViewActions(ctx: WorkspaceContext, deps: ViewActionsDeps): ViewActionsController {
  const { state, viewer, ribbon } = ctx;

  /** Value chosen in the Future menu of the Schedule ribbon. */
  let scheduleFuture: FutureStyle = 'hidden';
  /** Value chosen in the Color By menu of the Costs ribbon. */
  let costColor = 'item';
  function syncCostsRibbon(): void {
    ribbon.setMenuValue('costColor', costColor);
  }

  function syncNavigation(): void {
    ribbon.setPressed('walk', viewer.walking && !viewer.droning);
    ribbon.setPressed('drone', viewer.droning);
  }

  function toggleWalk(): void {
    if (viewer.walking && !viewer.droning) viewer.exitWalk();
    else {
      if (viewer.droning) viewer.exitWalk(); // from the drone straight to walking
      deps.wall.stop(); // walking and the Wall tool do not coexist
      if (!viewer.enterWalk()) toast('Open a model to walk through it', 'info');
    }
    syncNavigation();
  }

  function toggleDrone(): void {
    if (viewer.droning) viewer.exitWalk();
    else {
      if (viewer.walking) viewer.exitWalk(); // from walking straight to the drone
      deps.wall.stop();
      if (!viewer.enterDrone()) toast('Open a model to fly over it', 'info');
    }
    syncNavigation();
  }

  function walkAt(at: THREE.Vector3): void {
    if (viewer.walking) return;
    deps.wall.stop();
    viewer.enterWalk(at);
    syncNavigation();
  }

  function screenshot(): void {
    const a = document.createElement('a');
    a.href = viewer.screenshot();
    a.download = `${deps.views.docName()} - screenshot.png`;
    a.click();
  }

  /**
   * Render (BytePlus Seedream) over the 3D view. `preset` is the type chosen in the Render menu: it becomes the
   * default. With a saved key it starts at once; without one, or from Render Settings, the settings open first.
   * The capture goes at most 2048 px on its longest side.
   */
  async function render(settings: boolean, preset?: string): Promise<void> {
    if (preset) {
      saveRenderPrefs({ ...loadRenderPrefs(), preset });
    }
    let url = '';
    try {
      url = state.model ? viewer.screenshot() : '';
    } catch {
      url = '';
    }
    if (!url) return toast('Open a model to render it', 'info');
    const size = pngSize(url);
    let image = url;
    try {
      if (size && Math.max(size.width, size.height) > 2048) image = (await scaleDataUrl(url, size.width, size.height, 2048)).dataUrl;
    } catch {
      return toast('Could not capture the view', 'error');
    }
    const start = () => {
      const p = loadRenderPrefs();
      const from = viewer.getCameraState();
      startRenderOverlay({
        host: ctx.layout.view,
        request: {
          apiKey: p.apiKey,
          model: p.model,
          prompt: promptFor(p.preset, p.prompt),
          image,
          size: size ? sizeFor(size.width, size.height) : undefined,
        },
        label: presetById(p.preset).name,
        transport: renderTransport,
        hasMoved: () => cameraMoved(from, viewer.getCameraState()),
        docName: deps.views.docName(),
        onError: (message) => toast(message, 'error'),
      });
    };
    if (settings || !loadRenderPrefs().apiKey.trim()) openRenderPanel({ image, onRender: start });
    else start();
  }

  const actions = {
    schNewSchedule: () => void deps.modes().schedule?.newSchedule(),
    schNew: () => void deps.modes().schedule?.newTask(),
    schEdit: () => void deps.modes().schedule?.editTask(),
    schDelete: () => void deps.modes().schedule?.deleteTask(),
    schLink: () => deps.modes().schedule?.linkSelection(),
    schByLevel: () => void deps.modes().schedule?.tasksByLevel(),
    schCalendar: () => void deps.modes().schedule?.editCalendar(),
    schCritical: (pressed) => deps.modes().schedule?.setCritical(pressed),
    schBaseline: () => void deps.modes().schedule?.setBaseline(),
    schImport: () => void deps.modes().schedule?.importSchedule(),
    schExport: () => void deps.modes().schedule?.exportSchedule(),
    schFuture: (_pressed, value) => {
      scheduleFuture = value === 'ghost' ? 'ghost' : 'hidden';
      ribbon.setMenuValue('schFuture', scheduleFuture);
      deps.modes().schedule?.setFuture(scheduleFuture);
    },
    costEdit: () => void deps.modes().costs?.editItem(),
    costNewBudget: () => void deps.modes().costs?.newBudget(),
    costEditSystem: () => void deps.modes().costs?.editSystem(),
    costAssign: () => void deps.modes().costs?.assignToSelection(),
    costClearAssign: () => void deps.modes().costs?.clearAssignment(),
    costColor: (_pressed, value) => {
      costColor = value ?? costColor;
      ribbon.setMenuValue('costColor', costColor);
      deps.modes().costs?.setColorBy(costColor as ColorBy);
    },
    matNew: () => deps.modes().materials?.newMaterial(),
    matAssign: () => deps.modes().materials?.assignToSelection(),
    matRule: () => void deps.modes().materials?.assignByRule(),
    matColors: (pressed) => deps.modes().materials?.setColors(pressed),
    view3d: () => deps.views.openView({ kind: '3d' }),
    plan: () => deps.views.openPlan(),
    front: () => deps.views.openView({ kind: 'elevation', side: 'front' }),
    side: () => deps.views.openView({ kind: 'elevation', side: 'side' }),
    fit: () => viewer.fit(null),
    xray: (pressed) => deps.setToggle('xray', pressed),
    section: (pressed) => deps.setToggle('section', pressed),
    shadows: (pressed) => deps.setToggle('shadows', pressed),
    ao: (pressed) => deps.setToggle('ao', pressed),
    grid: (pressed) => deps.setToggle('grid', pressed),
    walk: () => toggleWalk(),
    drone: () => toggleDrone(),
    screenshot: () => screenshot(),
    render: (_pressed, value) => void render(false, value),
    renderSettings: () => void render(true),
    wall: (pressed) => (pressed ? deps.wall.start() : deps.wall.stop()),
    floor: (pressed) => (pressed ? deps.floor.start() : deps.floor.stop()),
    sketchFinish: () => void deps.floor.finish(),
    sketchCancel: () => deps.floor.stop(),
    sketchPick: () => deps.floor.setMode('pick'),
    sketchLine: () => deps.floor.setMode('line'),
    sketchRect: () => deps.floor.setMode('rect'),
    level: () => void deps.views.addLevel(),
    levels: (_pressed, value) => {
      if (isLevelsStyle(value)) {
        state.levelsStyle = value;
        saveLevelsStyle(value);
        ribbon.setMenuValue('levels', value);
        deps.views.refreshLevelViews();
      }
    },
    lod: (_pressed, value) => {
      // view bar › Detail ▾: detail level of the meshes that carry `studio::lod`
      const level = Number(value);
      if (!Number.isInteger(level)) return;
      viewer.setLod({ enabled: true, force: level });
    },
  } satisfies Record<ViewAction, ViewActionHandler>;

  return {
    actions,
    action: (a, pressed, value) => actions[a]?.(pressed, value),
    toggleWalk,
    toggleDrone,
    walkAt,
    syncCostsRibbon,
    scheduleFuture: () => scheduleFuture,
  };
}
