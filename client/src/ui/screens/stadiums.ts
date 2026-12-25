import { STADIUMS, type StadiumId } from '@crazy-strikerz/shared';
import { THEMES } from '../../render/stadium/themes.ts';
import { h } from '../components.ts';

const WEATHER = { petals: 'Beau temps', sand: 'Vent de sable', rain: 'Pluie fine', snow: 'Neige' } as const;

export interface StadiumPicker {
  selected: StadiumId | null;
  onPick: (stadium: StadiumId) => void;
  label?: string;
  /** A vote: how many voices each stadium has, and the one in the lead. */
  votes?: { counts: Partial<Record<StadiumId, number>>; leader: StadiumId };
}

/** The stadium cards, painted with the colours of each place. */
export const stadiumPicker = ({ selected, onPick, label = 'Stade', votes }: StadiumPicker) => {
  const cards = STADIUMS.map((id) => {
    const { name, sky, pitch, weather } = THEMES[id];
    const count = votes?.counts[id] ?? 0;
    const art = h('div', 'stadium-art');
    art.style.background = `linear-gradient(${sky.top}, ${sky.middle} 45%, ${sky.horizon} 62%, ${pitch.light} 62.5%, ${pitch.dark})`;
    const card = h(
      'button',
      `stadium-card stadium-${id}${id === selected ? ' selected' : ''}${votes?.leader === id ? ' leader' : ''}`,
      art,
      h('span', 'stadium-name', name),
      h('span', 'stadium-weather', WEATHER[weather.kind]),
      ...(count ? [h('span', 'stadium-votes', String(count))] : []),
    );
    card.setAttribute('aria-pressed', String(id === selected));
    card.addEventListener('click', () => {
      cards.forEach((c) => c.classList.toggle('selected', c === card));
      onPick(id);
    });
    return card;
  });
  return h('div', 'field', h('span', 'field-label', label), h('div', 'stadium-cards', ...cards));
};
