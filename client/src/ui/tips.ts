import { canReachBall, gaugeFull, type GameState, type PlayerState } from '@crazy-strikerz/shared';

/** What the tips need to know to name the keys of the device in use ("Maj" or "LT"). */
export type KeyName = (action: 'sprint' | 'kick' | 'tackle' | 'ulti' | 'jump') => string;

export interface Tip {
  id: string;
  text: (key: KeyName) => string;
  /** The moment it is useful, from the state of the match. */
  when: (state: GameState, me: PlayerState) => boolean;
}

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/**
 * The tips of the first matches: each one shows once, at the moment it helps (near the ball: how to shoot;
 * exhausted: let go of sprint…). In order of priority.
 */
export const MATCH_TIPS: readonly Tip[] = [
  {
    id: 'item',
    text: (key) => `Tu as un objet : ${key('ulti')} pour l’utiliser !`,
    when: (_, me) => me.item !== null,
  },
  {
    id: 'box',
    text: () => 'Mode Fiesta : passe sur une caisse « ? » pour prendre un objet.',
    when: (state, me) => state.fiesta && me.item === null,
  },
  {
    id: 'exhausted',
    text: (key) => `Épuisé ! Lâche ${key('sprint')} un moment pour récupérer ton endurance.`,
    when: (_, me) => me.exhausted,
  },
  {
    id: 'ulti',
    text: (key) => `Ta jauge d’ulti est pleine : appuie sur ${key('ulti')} !`,
    when: (_, me) => me.ulti !== null && gaugeFull(me) && me.ultiPhase === 'none',
  },
  {
    id: 'shoot',
    text: (key) =>
      `Maintiens ${key('kick')} pour charger un tir, relâche pour frapper. Un appui court = une passe.`,
    when: (state, me) => canReachBall(me, state.ball),
  },
  {
    id: 'tackle',
    text: (key) => `Un adversaire a le ballon : ${key('tackle')} pour un tacle glissé (pas de faute !).`,
    when: (state, me) =>
      state.players.some(
        (p) => p.team !== me.team && canReachBall(p, state.ball) && distance(p.position, me.position) < 5,
      ),
  },
  {
    id: 'header',
    text: (key) => `Le ballon est en l’air : ${key('jump')} puis ${key('kick')} pour une tête !`,
    when: (state, me) => state.ball.position.y > 1.6 && distance(state.ball.position, me.position) < 6,
  },
  {
    id: 'sprint',
    text: (key) => `Le ballon est loin : maintiens ${key('sprint')} pour sprinter.`,
    when: (state, me) => distance(state.ball.position, me.position) > 18,
  },
];

/** The tip to show now, among those not seen yet, or null. */
export const nextTip = (state: GameState, me: PlayerState, seen: readonly string[]): Tip | null =>
  state.match.phase === 'playing'
    ? (MATCH_TIPS.find((tip) => !seen.includes(tip.id) && tip.when(state, me)) ?? null)
    : null;

/** Shown while the game connects or looks for players. */
export const LOADING_TIPS: readonly string[] = [
  'Viser vers le haut en chargeant un tir donne un lob.',
  'Un tacle renverse l’adversaire 1,5 s : pas de faute, mais rate-le et c’est toi qui es en retard.',
  'La jauge d’ulti se remplit en jouant (passes, interceptions, tacles, tirs cadrés), jamais avec le temps.',
  'Une seule ulti à la fois par équipe : parlez-vous avec les messages rapides (touches 1 à 4) !',
  'Le Mur bloque aussi tes coéquipiers : pose-le du bon côté.',
  'Le Gel ne dure que 4 s : protège le ballon et attends que ça passe.',
  'La Frappe de feu est sûre de près, de plus en plus risquée de loin.',
  'Contre une ulti offensive, sois à 2 m avec ta jauge pleine et appuie sur F pendant l’annonce : clash !',
  'L’endurance remonte quand tu ne sprintes pas. Épuisé, tu es lent un moment.',
  'Pendant un clash, tape les lettres vite et juste : chaque erreur coûte cher.',
  'Avec une manette, les lettres du clash se tapent avec A, B, X et Y.',
  'Chaque match terminé rapporte de l’XP à ton compte, même perdu.',
];

export const randomLoadingTip = (random: () => number = Math.random): string =>
  LOADING_TIPS[Math.floor(random() * LOADING_TIPS.length)]!;
