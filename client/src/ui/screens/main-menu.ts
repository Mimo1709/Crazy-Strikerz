import { h } from '../components.ts';

/** The game's name, each letter bouncing on its own beat. */
export const logo = () => {
  const word = (text: string, offset: number, className: string) =>
    h(
      'span',
      `logo-word ${className}`,
      ...[...text].map((letter, i) => {
        const node = h('span', 'logo-letter', letter);
        node.style.setProperty('--i', String(i + offset));
        return node;
      }),
    );
  return h('div', 'logo', word('Crazy', 0, 'epi'), word('Strikerz', 3, 'strikers'));
};
