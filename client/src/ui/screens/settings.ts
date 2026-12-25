import type { Quality, Settings } from '../../core/settings.ts';
import { button, choice, h, panel, slider, title } from '../components.ts';

const QUALITY_OPTIONS: { value: Quality; label: string }[] = [
  { value: 'low', label: 'Basse' },
  { value: 'medium', label: 'Moyenne' },
  { value: 'high', label: 'Haute' },
];

const toggleFullscreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => undefined);
};

/** Volume, fullscreen, graphics and mouse sensitivity. Every change applies and is saved immediately. */
export const settingsScreen = (
  initial: Settings,
  onChange: (settings: Settings) => void,
  onBack: () => void,
) => {
  const settings = { ...initial };
  const update = (patch: Partial<Settings>) => {
    Object.assign(settings, patch);
    onChange({ ...settings });
  };
  const screen = panel(
    title('Réglages'),
    slider(
      'Effets et foule',
      { min: 0, max: 1, step: 0.05, value: settings.volume },
      (v) => `${Math.round(v * 100)} %`,
      (volume) => update({ volume }),
    ),
    slider(
      'Musique',
      { min: 0, max: 1, step: 0.05, value: settings.music },
      (v) => `${Math.round(v * 100)} %`,
      (music) => update({ music }),
    ),
    slider(
      'Sensibilité de la souris',
      { min: 0.3, max: 2, step: 0.1, value: settings.sensitivity },
      (v) => `× ${v.toFixed(1)}`,
      (sensitivity) => update({ sensitivity }),
    ),
    choice('Graphismes', QUALITY_OPTIONS, settings.quality, (quality) => update({ quality })),
    slider(
      'Tremblements de l’écran',
      { min: 0, max: 1, step: 0.1, value: settings.shake },
      (v) => (v === 0 ? 'Aucun' : `${Math.round(v * 100)} %`),
      (shake) => update({ shake }),
    ),
    choice(
      'Flashs lumineux',
      [
        { value: false, label: 'Normaux' },
        { value: true, label: 'Réduits' },
      ],
      settings.reduceFlashes,
      (reduceFlashes) => update({ reduceFlashes }),
    ),
    h(
      'div',
      'menu',
      button('Plein écran', toggleFullscreen, 'secondary'),
      button('Retour', onBack, 'secondary'),
    ),
  );
  screen.classList.add('wide', 'columns');
  return screen;
};
