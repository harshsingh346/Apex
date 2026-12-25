import { useState } from 'react';
import {
  CAR_PRESETS,
  CarBodyId,
  NormalViewMode,
  PAINT_SWATCHES,
  PaintFinish,
  SpoilerStyle,
  TimePreset,
  VehicleConfig,
  WeatherType,
  WheelStyle,
} from '../game/types';
import type { IblMode } from '../game/ibl';
import type { ClearcoatMode } from '../game/clearcoat';

interface GarageModalProps {
  vehicle: VehicleConfig;
  onChangeVehicle: (next: VehicleConfig) => void;
  weather: WeatherType;
  onChangeWeather: (w: WeatherType) => void;
  timeOfDay: number;
  onChangeTimeOfDay: (h: number) => void;
  onSelectTimePreset: (p: TimePreset) => void;
  autoCycle: boolean;
  onToggleAutoCycle: (enabled: boolean) => void;
  normalIntensity: number;
  onChangeNormalIntensity: (val: number) => void;
  normalViewMode: NormalViewMode;
  onChangeNormalViewMode: (mode: NormalViewMode) => void;
  interiorEnabled: boolean;
  onToggleInteriorEnabled: (enabled: boolean) => void;
  interiorDepth: number;
  onChangeInteriorDepth: (depth: number) => void;
  interiorOccupancy: number;
  onChangeInteriorOccupancy: (occ: number) => void;
  contactShadowsEnabled: boolean;
  onToggleContactShadows: (enabled: boolean) => void;
  contactShadowStrength: number;
  onChangeContactShadowStrength: (strength: number) => void;
  iblMode: IblMode;
  onChangeIblMode: (mode: IblMode) => void;
  iblIntensity: number;
  onChangeIblIntensity: (intensity: number) => void;
  bloomEnabled: boolean;
  onToggleBloom: (enabled: boolean) => void;
  emissiveIntensity: number;
  onChangeEmissiveIntensity: (intensity: number) => void;
  bloomStrength: number;
  onChangeBloomStrength: (strength: number) => void;
  bloomThreshold: number;
  onChangeBloomThreshold: (threshold: number) => void;
  bloomRadius: number;
  onChangeBloomRadius: (radius: number) => void;
  planarEnabled: boolean;
  onTogglePlanar: (enabled: boolean) => void;
  planarIntensity: number;
  onChangePlanarIntensity: (intensity: number) => void;
  gpuParticlesEnabled: boolean;
  onToggleGpuParticles: (enabled: boolean) => void;
  gpuParticleDensity: number;
  onChangeGpuParticleDensity: (density: number) => void;
  motionBlurEnabled: boolean;
  onToggleMotionBlur: (enabled: boolean) => void;
  motionBlurStrength: number;
  onChangeMotionBlurStrength: (strength: number) => void;
  clearcoatMode: ClearcoatMode;
  onChangeClearcoatMode: (mode: ClearcoatMode) => void;
  clearcoatStrength: number;
  onChangeClearcoatStrength: (strength: number) => void;
  clearcoatRoughness: number;
  onChangeClearcoatRoughness: (roughness: number) => void;
  volumetricEnabled: boolean;
  onToggleVolumetric: (enabled: boolean) => void;
  volumetricIntensity: number;
  onChangeVolumetricIntensity: (intensity: number) => void;
  onBack: () => void;
  onRaceNow: () => void;
}

type TabId = 'body' | 'paint' | 'wheels' | 'tuning' | 'world' | 'normals' | 'interiors' | 'shadows' | 'ibl' | 'glow' | 'reflect' | 'fx' | 'coat' | 'rays';

const FINISHES: Array<{ id: PaintFinish; label: string }> = [
  { id: 'gloss', label: 'Gloss' },
  { id: 'metallic', label: 'Metallic' },
  { id: 'matte', label: 'Matte' },
  { id: 'pearl', label: 'Pearl' },
];

const WHEEL_STYLES: Array<{ id: WheelStyle; label: string }> = [
  { id: 'five_spoke', label: 'Five-Spoke' },
  { id: 'turbine', label: 'Turbine' },
  { id: 'mesh', label: 'Mesh' },
];

const SPOILER_STYLES: Array<{ id: SpoilerStyle; label: string }> = [
  { id: 'none', label: 'Clean' },
  { id: 'lip', label: 'Lip' },
  { id: 'gt_wing', label: 'GT Wing' },
  { id: 'swan_neck', label: 'Swan Neck' },
];

const WHEEL_COLORS = [
  { name: 'Anthracite', hex: '#1e293b' },
  { name: 'Alloy Silver', hex: '#cbd5e1' },
  { name: 'Bronze Gold', hex: '#a16207' },
  { name: 'Obsidian', hex: '#0f172a' },
  { name: 'Pure White', hex: '#f1f5f9' },
];

const UNDERGLOW_COLORS = [
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Cyan', hex: '#06b6d4' },
  { name: 'Crimson', hex: '#ef4444' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Ice', hex: '#e2e8f0' },
];

export function GarageModal({
  vehicle,
  onChangeVehicle,
  weather,
  onChangeWeather,
  timeOfDay,
  onChangeTimeOfDay,
  onSelectTimePreset,
  autoCycle,
  onToggleAutoCycle,
  normalIntensity,
  onChangeNormalIntensity,
  normalViewMode,
  onChangeNormalViewMode,
  interiorEnabled,
  onToggleInteriorEnabled,
  interiorDepth,
  onChangeInteriorDepth,
  interiorOccupancy,
  onChangeInteriorOccupancy,
  contactShadowsEnabled,
  onToggleContactShadows,
  contactShadowStrength,
  onChangeContactShadowStrength,
  iblMode,
  onChangeIblMode,
  iblIntensity,
  onChangeIblIntensity,
  bloomEnabled,
  onToggleBloom,
  emissiveIntensity,
  onChangeEmissiveIntensity,
  bloomStrength,
  onChangeBloomStrength,
  bloomThreshold,
  onChangeBloomThreshold,
  bloomRadius,
  onChangeBloomRadius,
  planarEnabled,
  onTogglePlanar,
  planarIntensity,
  onChangePlanarIntensity,
  gpuParticlesEnabled,
  onToggleGpuParticles,
  gpuParticleDensity,
  onChangeGpuParticleDensity,
  motionBlurEnabled,
  onToggleMotionBlur,
  motionBlurStrength,
  onChangeMotionBlurStrength,
  clearcoatMode,
  onChangeClearcoatMode,
  clearcoatStrength,
  onChangeClearcoatStrength,
  clearcoatRoughness,
  onChangeClearcoatRoughness,
  volumetricEnabled,
  onToggleVolumetric,
  volumetricIntensity,
  onChangeVolumetricIntensity,
  onBack,
  onRaceNow,
}: GarageModalProps) {
  const [tab, setTab] = useState<TabId>('body');

  const update = (patch: Partial<VehicleConfig>) => {
    onChangeVehicle({ ...vehicle, ...patch });
  };

  const updateTuning = (key: keyof VehicleConfig['tuning'], val: number) => {
    onChangeVehicle({
      ...vehicle,
      tuning: { ...vehicle.tuning, [key]: val },
    });
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-pad-hud sm:p-4 md:p-6">
      {/* Top minimal bar */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 pointer-events-auto shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-200 hover:text-white rounded-sm cursor-pointer whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'rgba(11, 16, 24, 0.9)', border: '1px solid rgba(148, 163, 184, 0.3)' }}
          >
            Back
          </button>
          <div className="hud-text-shadow min-w-0">
            <h1 className="font-display text-lg sm:text-xl md:text-2xl font-bold uppercase tracking-wider text-white leading-none truncate">
              Garage
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate hidden sm:block">
              Drag to orbit · {CAR_PRESETS[vehicle.body].label}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRaceNow}
          className="font-display px-4 sm:px-6 py-2 sm:py-2.5 text-xs sm:text-sm font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 rounded-sm cursor-pointer whitespace-nowrap shrink-0"
        >
          Race Car
        </button>
      </div>

      {/* Unified dock keeping center 3D car clear across portrait, landscape, and desktop */}
      <div
        className="pointer-events-auto mx-auto w-full max-w-[1160px] max-h-[46dvh] [@media(max-height:500px)]:max-h-[56dvh] md:max-h-none flex flex-col rounded-sm overflow-hidden"
        style={{ backgroundColor: 'rgba(10, 14, 22, 0.92)', border: '1px solid rgba(148, 163, 184, 0.24)' }}
      >
        {/* Tab Row */}
        <div
          role="tablist"
          aria-label="Garage customization tabs"
          className="flex items-center gap-1 px-2.5 sm:px-3 pt-2 pb-2 border-b border-white/10 overflow-x-auto no-scrollbar shrink-0"
        >
          {(
            [
              { id: 'body', label: 'Chassis' },
              { id: 'paint', label: 'Paint' },
              { id: 'wheels', label: 'Wheels' },
              { id: 'tuning', label: 'Tuning' },
              { id: 'world', label: 'Time' },
              { id: 'normals', label: 'Normals' },
              { id: 'interiors', label: 'Interiors' },
              { id: 'shadows', label: 'Shadows' },
              { id: 'ibl', label: 'IBL' },
              { id: 'glow', label: 'Glow' },
              { id: 'reflect', label: 'Reflect' },
              { id: 'fx', label: 'FX' },
              { id: 'coat', label: 'Coat' },
              { id: 'rays', label: 'Rays' },
            ] as Array<{ id: TabId; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-2 py-2 text-[10.5px] font-semibold uppercase tracking-wider rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="p-3 sm:p-4 overflow-y-auto">
          {tab === 'body' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {(Object.keys(CAR_PRESETS) as CarBodyId[]).map((bodyId) => {
                const preset = CAR_PRESETS[bodyId];
                const active = vehicle.body === bodyId;
                return (
                  <button
                    key={bodyId}
                    type="button"
                    onClick={() => update({ body: bodyId })}
                    className={`text-left p-3 rounded-sm transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/18 border border-amber-400'
                        : 'bg-white/5 border border-white/10 hover:bg-white/10'
                    }`}
                  >
                    <div className="font-display text-sm font-bold text-white uppercase tracking-wide">
                      {preset.label}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">{preset.subtitle}</div>
                    <div className="mt-2.5 flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                      <span>PWR {Math.round(preset.basePower * 100)}</span>
                      <span>GRIP {Math.round(preset.baseGrip * 100)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'paint' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Primary Color
                </div>
                <div className="flex flex-wrap gap-2">
                  {PAINT_SWATCHES.map((s) => (
                    <button
                      key={s.hex}
                      type="button"
                      aria-label={`Paint ${s.name}`}
                      title={s.name}
                      onClick={() => update({ color: s.hex })}
                      className={`w-7 h-7 rounded-sm cursor-pointer transition-transform ${
                        vehicle.color.toLowerCase() === s.hex.toLowerCase()
                          ? 'ring-2 ring-amber-400 scale-110'
                          : 'ring-1 ring-white/25 hover:scale-105'
                      }`}
                      style={{ backgroundColor: s.hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Finish
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FINISHES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => update({ finish: f.id })}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        vehicle.finish === f.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-slate-400 tabular-nums">
                  {vehicle.finish === 'metallic'
                    ? 'Clearcoat 1.00 · Metalness 0.88 · Roughness 0.20 · Micro-Flake'
                    : vehicle.finish === 'pearl'
                      ? 'Iridescence 0.85 · Clearcoat 1.00 · Metalness 0.58 · Roughness 0.16'
                      : vehicle.finish === 'matte'
                        ? 'Clearcoat 0.05 · Metalness 0.12 · Roughness 0.72 · Satin Flake'
                        : 'Clearcoat 1.00 · Metalness 0.18 · Roughness 0.18'}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Racing Stripe
                  </span>
                  <button
                    type="button"
                    onClick={() => update({ hasStripe: !vehicle.hasStripe })}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm cursor-pointer ${
                      vehicle.hasStripe ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {vehicle.hasStripe ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="flex gap-2">
                  {['#f8fafc', '#111827', '#f59e0b', '#dc2626', '#38bdf8'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Stripe color ${hex}`}
                      onClick={() => update({ stripeColor: hex, hasStripe: true })}
                      className={`w-6 h-6 rounded-sm cursor-pointer ${
                        vehicle.stripeColor === hex && vehicle.hasStripe
                          ? 'ring-2 ring-amber-400'
                          : 'ring-1 ring-white/25'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'wheels' && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Rim Style
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHEEL_STYLES.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => update({ wheelStyle: w.id })}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        vehicle.wheelStyle === w.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Rim Finish
                </div>
                <div className="flex gap-2">
                  {WHEEL_COLORS.map((wc) => (
                    <button
                      key={wc.hex}
                      type="button"
                      aria-label={`Rim color ${wc.name}`}
                      title={wc.name}
                      onClick={() => update({ wheelColor: wc.hex })}
                      className={`w-7 h-7 rounded-sm cursor-pointer ${
                        vehicle.wheelColor === wc.hex ? 'ring-2 ring-amber-400' : 'ring-1 ring-white/25'
                      }`}
                      style={{ backgroundColor: wc.hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Rear Spoiler
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SPOILER_STYLES.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => update({ spoiler: sp.id })}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        vehicle.spoiler === sp.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Underglow
                  </span>
                  <button
                    type="button"
                    onClick={() => update({ underglowEnabled: !vehicle.underglowEnabled })}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm cursor-pointer ${
                      vehicle.underglowEnabled ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {vehicle.underglowEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="flex gap-2">
                  {UNDERGLOW_COLORS.map((ug) => (
                    <button
                      key={ug.hex}
                      type="button"
                      aria-label={`Underglow ${ug.name}`}
                      title={ug.name}
                      onClick={() => update({ underglow: ug.hex, underglowEnabled: true })}
                      className={`w-6 h-6 rounded-sm cursor-pointer ${
                        vehicle.underglow === ug.hex && vehicle.underglowEnabled
                          ? 'ring-2 ring-amber-400'
                          : 'ring-1 ring-white/25'
                      }`}
                      style={{ backgroundColor: ug.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'tuning' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-5">
              {(
                [
                  { key: 'engine', label: 'Engine Output' },
                  { key: 'tires', label: 'Tire Compound' },
                  { key: 'aero', label: 'Downforce' },
                  { key: 'brakes', label: 'Brake Force' },
                ] as const
              ).map((item) => (
                <label key={item.key} className="block">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-slate-200">{item.label}</span>
                    <span className="font-display font-bold text-amber-400 tabular-nums">
                      {vehicle.tuning[item.key]}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={vehicle.tuning[item.key]}
                    onChange={(e) => updateTuning(item.key, Number(e.target.value))}
                    className="race-slider w-full"
                  />
                </label>
              ))}
            </div>
          )}

          {tab === 'world' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Time Presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'dawn', label: 'Dawn' },
                      { id: 'midday', label: 'Midday' },
                      { id: 'sunset', label: 'Sunset' },
                      { id: 'night', label: 'Night' },
                    ] as Array<{ id: TimePreset; label: string }>
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectTimePreset(p.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-white/10 text-slate-100 hover:bg-white/20 rounded-sm cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-slate-300 font-medium">Clock</span>
                  <button
                    type="button"
                    onClick={() => onToggleAutoCycle(!autoCycle)}
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded-sm cursor-pointer ${
                      autoCycle ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    Auto Cycle {autoCycle ? 'On' : 'Off'}
                  </button>
                </div>
                <input
                  type="range"
                  aria-label="Time of day slider"
                  min={0}
                  max={23.95}
                  step={0.1}
                  value={timeOfDay}
                  onChange={(e) => onChangeTimeOfDay(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Weather
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'clear', label: 'Clear' },
                      { id: 'overcast', label: 'Overcast' },
                      { id: 'rain', label: 'Rain' },
                      { id: 'fog', label: 'Fog' },
                    ] as Array<{ id: WeatherType; label: string }>
                  ).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onChangeWeather(w.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                        weather === w.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'normals' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  View Mode
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'lit', label: 'Lit PBR' },
                      { id: 'flat', label: 'Flat' },
                      { id: 'normals', label: 'Normal Buffer' },
                    ] as Array<{ id: NormalViewMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeNormalViewMode(m.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        normalViewMode === m.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Relief Intensity</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(normalIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Normal map relief intensity"
                  min={0}
                  max={2}
                  step={0.05}
                  value={normalIntensity}
                  onChange={(e) => onChangeNormalIntensity(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Tangent-Space Channels
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed tabular-nums">
                  OpenGL +Y aligned · Vertex tangents on road, curbs & barriers · 2x2 twill carbon, treaded tires, paint flake, brushed rims, facades & water ripples
                </p>
              </div>
            </div>
          )}

          {tab === 'interiors' && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-5 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Window Shader
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleInteriorEnabled(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      interiorEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    3D Rooms
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleInteriorEnabled(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      !interiorEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    Flat Glass
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Room Depth</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {interiorDepth.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Interior room depth"
                  min={0.5}
                  max={2.2}
                  step={0.1}
                  value={interiorDepth}
                  onChange={(e) => onChangeInteriorDepth(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Lit Occupancy</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(interiorOccupancy * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Interior lit room occupancy"
                  min={0}
                  max={1}
                  step={0.02}
                  value={interiorOccupancy}
                  onChange={(e) => onChangeInteriorOccupancy(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Ray-AABB Parallax
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  World-scaled rooms with ceilings, floors, furniture planes, blinds & Fresnel glass
                </p>
              </div>
            </div>
          )}

          {tab === 'shadows' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Contact AO
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleContactShadows(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      contactShadowsEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    On
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleContactShadows(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      !contactShadowsEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    Off
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">AO Strength</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(contactShadowStrength * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Contact shadow AO strength"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={contactShadowStrength}
                  onChange={(e) => onChangeContactShadowStrength(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Grounded AO Layers
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Per-wheel & chassis AO · Barrier/curb gutter strips · Building, tree, lamp, gantry & grandstand bases
                </p>
              </div>
            </div>
          )}

          {tab === 'ibl' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Environment Probe
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'city', label: 'City Sky' },
                      { id: 'studio', label: 'Studio' },
                      { id: 'off', label: 'Off' },
                    ] as Array<{ id: IblMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeIblMode(m.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        iblMode === m.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Reflection Intensity</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(iblIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Image-based lighting reflection intensity"
                  min={0}
                  max={2}
                  step={0.05}
                  value={iblIntensity}
                  onChange={(e) => onChangeIblIntensity(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  PMREM Radiance Map
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {iblMode === 'city'
                    ? 'Live HDR sky dome · Sun disc & Mie halo · 360° lit skyline · Highway lamp strips · Wet road bounce'
                    : iblMode === 'studio'
                      ? 'Neutral softbox studio environment for paint & chrome inspection'
                      : 'Environment reflections disabled — direct directional & hemisphere lights only'}
                </p>
              </div>
            </div>
          )}

          {tab === 'glow' && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  HDR Bloom
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleBloom(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      bloomEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    On
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBloom(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      !bloomEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    Off
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Strength</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(bloomStrength * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="HDR bloom strength"
                  min={0}
                  max={2}
                  step={0.05}
                  value={bloomStrength}
                  onChange={(e) => onChangeBloomStrength(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Threshold</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {bloomThreshold.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="HDR bloom threshold"
                  min={0.6}
                  max={2.4}
                  step={0.02}
                  value={bloomThreshold}
                  onChange={(e) => onChangeBloomThreshold(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Radius</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(bloomRadius * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="HDR bloom radius"
                  min={0}
                  max={1}
                  step={0.02}
                  value={bloomRadius}
                  onChange={(e) => onChangeBloomRadius(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Emissive</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(emissiveIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Emissive material intensity"
                  min={0}
                  max={2}
                  step={0.05}
                  value={emissiveIntensity}
                  onChange={(e) => onChangeEmissiveIntensity(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>
            </div>
          )}

          {tab === 'reflect' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Planar Mirror
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onTogglePlanar(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      planarEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    On
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePlanar(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      !planarEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    Off
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Reflectivity</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(planarIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Planar reflection intensity"
                  min={0}
                  max={2}
                  step={0.05}
                  value={planarIntensity}
                  onChange={(e) => onChangePlanarIntensity(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Mirrored Camera Pass
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Real-time asphalt & bay mirrors · Fresnel grazing falloff · FBM rain puddles · Animated ripple distortion
                </p>
              </div>
            </div>
          )}

          {tab === 'fx' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  GPU Particles
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleGpuParticles(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      gpuParticlesEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    On
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleGpuParticles(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      !gpuParticlesEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    Off
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Particle Density</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(gpuParticleDensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="GPU particle density"
                  min={0}
                  max={2}
                  step={0.05}
                  value={gpuParticleDensity}
                  onChange={(e) => onChangeGpuParticleDensity(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Motion Blur
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleMotionBlur(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      motionBlurEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    On
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleMotionBlur(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      !motionBlurEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    Off
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Blur Strength</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(motionBlurStrength * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Motion blur strength"
                  min={0}
                  max={2}
                  step={0.05}
                  value={motionBlurStrength}
                  onChange={(e) => onChangeMotionBlurStrength(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>
            </div>
          )}

          {tab === 'coat' && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Clearcoat
                </div>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'factory', label: 'Factory' },
                      { id: 'wet', label: 'Wet' },
                    ] as Array<{ id: ClearcoatMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeClearcoatMode(opt.id)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        clearcoatMode === opt.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Coat Strength</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(clearcoatStrength * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Clearcoat strength"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={clearcoatStrength}
                  onChange={(e) => onChangeClearcoatStrength(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Coat Roughness</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(clearcoatRoughness * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Clearcoat roughness"
                  min={0}
                  max={0.6}
                  step={0.01}
                  value={clearcoatRoughness}
                  onChange={(e) => onChangeClearcoatRoughness(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Dual-Layer Lacquer
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Dielectric topcoat over metallic flakes with independent rain-droplet micro-normals.
                </p>
              </div>
            </div>
          )}

          {tab === 'rays' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Volumetric Light
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleVolumetric(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      volumetricEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    On
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleVolumetric(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                      !volumetricEnabled
                        ? 'bg-slate-100 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    Off
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-200">Beam Intensity</span>
                  <span className="font-display font-bold text-amber-400 tabular-nums">
                    {Math.round(volumetricIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Volumetric beam intensity"
                  min={0}
                  max={2}
                  step={0.05}
                  value={volumetricIntensity}
                  onChange={(e) => onChangeVolumetricIntensity(Number(e.target.value))}
                  className="race-slider w-full"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Atmospheric Scattering
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Fresnel-softened streetlamp cones, twin headlight shafts, gantry curtains, and low-sun god-rays.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
