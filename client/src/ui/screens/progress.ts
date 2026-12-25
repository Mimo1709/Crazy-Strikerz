import { levelOf, rankOf, tierOf, type ProgressMessage } from '@crazy-strikerz/shared';
import { h } from '../components.ts';

/** A level as a small badge: "Nv 12" (its rank in the tooltip). */
export const levelBadge = (xp: number) => {
  const { level } = levelOf(xp);
  const rank = rankOf(level);
  const badge = h('span', 'level-badge', `Nv ${level}`);
  badge.title = rank.name;
  return badge;
};

/** The XP bar of a level: how far the player is toward the next one. */
export const xpBar = (xp: number) => {
  const { into, needed } = levelOf(xp);
  const fill = h('div', 'xp-fill');
  fill.style.width = `${Math.round((100 * into) / needed)}%`;
  return h('div', 'xp-bar', fill, h('span', 'xp-text', `${into} / ${needed} XP`));
};

/**
 * At the end of a match: the XP earned, the bar filling from where it was to where it is now, and a big
 * "NIVEAU 5 !" when a level was reached.
 */
/** A ranked match: the points won or lost, and the rank reached. */
export const ratingLine = (before: number, after: number) => {
  const diff = after - before;
  const tier = tierOf(after);
  const promoted = tier.min > tierOf(before).min;
  return h(
    'div',
    `rating-change ${diff >= 0 ? 'up' : 'down'}`,
    `${diff >= 0 ? '+' : ''}${diff} pts classé · ${tier.icon} ${tier.name} (${after})`,
    ...(promoted ? [h('strong', 'level-up', ` Promu ${tier.name} !`)] : []),
  );
};

export const xpGain = ({ xp, before, after, rating }: ProgressMessage) => {
  const from = levelOf(before);
  const to = levelOf(after);
  const fill = h('div', 'xp-fill');
  // Starts where it was (or empty after a level up), then fills.
  fill.style.width = `${to.level > from.level ? 0 : Math.round((100 * from.into) / from.needed)}%`;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => (fill.style.width = `${Math.round((100 * to.into) / to.needed)}%`)),
  );
  return h(
    'div',
    'xp-gain',
    h('div', 'xp-earned', `+${xp} XP`),
    ...(to.level > from.level ? [h('div', 'level-up', `Niveau ${to.level} !`)] : []),
    h('div', 'xp-bar', fill, h('span', 'xp-text', `Nv ${to.level} · ${to.into} / ${to.needed} XP`)),
    ...(rating ? [ratingLine(rating.before, rating.after)] : []),
  );
};
