import { KITS, type KitId } from '@crazy-strikerz/shared';
import { h } from '../components.ts';

/** A row of shirt colours: click one to wear it. */
export const kitPicker = (label: string, selected: KitId, onPick: (kit: KitId) => void) => {
  const row = h('div', 'kit-row');
  const swatches = KITS.map((kit) => {
    const node = h('button', 'kit-swatch');
    node.style.setProperty('--kit', kit.color);
    node.style.setProperty('--trim', kit.trim);
    node.title = kit.name;
    node.setAttribute('aria-label', kit.name);
    node.classList.toggle('selected', kit.id === selected);
    node.addEventListener('click', () => {
      swatches.forEach((s) => s.classList.remove('selected'));
      node.classList.add('selected');
      onPick(kit.id);
    });
    return node;
  });
  row.append(...swatches);
  return h('div', 'field', h('span', 'field-label', label), row);
};
