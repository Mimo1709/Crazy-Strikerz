import { button, h, panel, tagline, title } from '../components.ts';

export interface PauseActions {
  online: boolean;
  /** In the tutorial, quitting means leaving it. */
  tutorial?: boolean;
  onResume: () => void;
  onControls: () => void;
  onSettings: () => void;
  /** The cards of the ultis, or of the items in Fiesta. */
  fiesta?: boolean;
  onUltis: () => void;
  onQuit: () => void;
}

/** Escape during a match. Against the bot the game stops; online the match goes on. */
export const pauseMenu = (actions: PauseActions) =>
  panel(
    title('Pause'),
    ...(actions.online ? [tagline('Le match continue pour les autres')] : []),
    h(
      'div',
      'menu',
      button('Reprendre', actions.onResume),
      button('Commandes', actions.onControls, 'secondary'),
      button(actions.fiesta ? 'Fiches des objets' : 'Fiches des ultis', actions.onUltis, 'secondary'),
      button('Réglages', actions.onSettings, 'secondary'),
      button(
        actions.tutorial ? 'Quitter le tutoriel' : actions.online ? 'Quitter la partie' : 'Quitter le match',
        actions.onQuit,
        'secondary',
      ),
    ),
  );
