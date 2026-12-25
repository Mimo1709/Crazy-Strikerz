import { FIESTA, ITEM_CATEGORY, ITEM_KINDS, type ItemKind } from '@crazy-strikerz/shared';
import { ITEM_COLORS } from '../../render/fiesta-fx.ts';
import { itemIcon } from '../../render/item-icons.ts';
import { button, h, title } from '../components.ts';
import { seconds } from './labels.ts';

export const ITEM_LABELS: Record<ItemKind, string> = {
  turbo: 'Turbo',
  magnet: 'Aimant',
  bolt: 'Éclair',
  ice: 'Patinoire',
  banana: 'Banane',
};

/** What each item does, with the game's own numbers. */
export const ITEM_INFO: Record<ItemKind, string> = {
  turbo: `Tu cours ${Math.round((FIESTA.turbo.speed - 1) * 100)} % plus vite pendant ${seconds(FIESTA.turbo.duration)}.`,
  magnet: `Le ballon vient à tes pieds pendant ${seconds(FIESTA.magnet.duration)}, jusqu’à ${FIESTA.magnet.range} m.`,
  bolt: `Foudroie l’adversaire le plus proche du ballon : au sol ${seconds(FIESTA.bolt.stun)}.`,
  ice: `Une plaque de glace devant toi pendant ${seconds(FIESTA.ice.duration)}. Ça glisse pour tout le monde !`,
  banana: 'Posée derrière toi : le premier adversaire qui marche dessus glisse.',
};

export const itemImage = (kind: ItemKind, className: string) => {
  const image = h('img', className);
  image.src = itemIcon(kind);
  image.alt = ITEM_LABELS[kind];
  return image;
};

/** The cards of the Fiesta items. */
export const itemGuide = (onBack: () => void) =>
  h(
    'div',
    'panel wide ulti-guide',
    title('Les objets Fiesta'),
    h(
      'div',
      'guide-cards items',
      ...ITEM_KINDS.map((kind) => {
        const card = h(
          'div',
          `guide-card item ${ITEM_CATEGORY[kind] === 'bonus' ? 'offensive' : 'defensive'}`,
          itemImage(kind, 'item-picture'),
          h('div', 'guide-name', ITEM_LABELS[kind]),
          h('span', 'ulti-card-badge', ITEM_CATEGORY[kind] === 'bonus' ? 'Bonus' : 'Malus'),
          h('p', 'guide-effect', ITEM_INFO[kind]),
        );
        card.style.setProperty('--ulti', ITEM_COLORS[kind]);
        return card;
      }),
    ),
    h(
      'p',
      'hint',
      'Passe sur une caisse pour prendre un objet, utilise-le avec la touche de l’ulti. L’équipe menée a plus de chance d’avoir les plus forts.',
    ),
    h('div', 'menu', button('Retour', onBack, 'secondary')),
  );
