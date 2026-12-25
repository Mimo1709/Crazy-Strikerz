import type { PatchNote } from '@crazy-strikerz/shared';
import { button, h, panel, title } from '../components.ts';

/** A date as "17 décembre 2026". */
export const noteDate = (iso: string): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** The Nouveautés screen: what changed in each version, newest first. */
export const patchNotes = (notes: readonly PatchNote[], onBack: () => void) =>
  panel(
    title('Nouveautés'),
    h(
      'div',
      'patch-notes',
      ...notes.map((note) =>
        h(
          'section',
          'patch-note',
          h('h2', '', `Version ${note.version} · ${note.title}`),
          h('p', 'hint', noteDate(note.date)),
          h('ul', '', ...note.changes.map((change) => h('li', '', change))),
        ),
      ),
    ),
    h('div', 'menu', button('Compris !', onBack)),
  );
