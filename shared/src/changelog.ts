/** One version of the game, as shown in the Nouveautés screen. */
export interface PatchNote {
  version: string;
  /** ISO date. */
  date: string;
  title: string;
  changes: string[];
}

/** Every version, newest first. A new version goes at the top. */
export const CHANGELOG: readonly PatchNote[] = [
  {
    version: '1.2',
    date: '2026-12-29',
    title: 'Fiesta et nouveaux stades',
    changes: [
      'Nouveau : le mode Fiesta (2v2 et 3v3), des caisses sur le terrain et 5 objets à la place des ultis.',
      'Nouveau : trois stades, la plage, le toit de nuit et la montagne, chacun avec sa météo.',
      'Nouveau : le vote du stade dans les parties privées, et le choix du stade contre des bots.',
      'Nouveau : le replay de chaque but, avec la fin au ralenti.',
      'Nouveau : les spectateurs choisissent leur vue : le ballon, un joueur ou la vue télé.',
      'Nouveau : le public et la musique suivent le match.',
      'Graphismes : joueurs, ballon, stades, public et lumières entièrement refaits.',
    ],
  },
  {
    version: '1.1',
    date: '2026-12-17',
    title: 'Compétition et social',
    changes: [
      'Nouveau : le mode Classé (1v1, 2v2, 3v3), des rangs de Bronze à Légende selon tes points.',
      'Nouveau : le classement mondial et le classement entre amis.',
      'Nouveau : le bilan de fin de match, avec les stats de chaque joueur et le MVP.',
      'Nouveau : l’historique de tes derniers matchs, dans ton profil.',
      'Nouveau : les statistiques d’équilibrage des ultis, mesurées sur 600 matchs de bots.',
      'Équilibrage : Frappe de feu moins sûre près du but (90 % au lieu de 100 %, 70 % au lieu de 80 %) et dans les coins (50 % au lieu de 60 %).',
      'Équilibrage : Mur plus long (5 s au lieu de 4) et plus large (10 m au lieu de 8).',
      'Équilibrage : Gel un peu plus court (3,5 s au lieu de 4).',
      'Manette : les axes des sticks se règlent dans Commandes, la caméra ne monte plus toute seule.',
    ],
  },
  {
    version: '1.0',
    date: '2026-12-03',
    title: 'Comptes et prise en main',
    changes: [
      'Comptes joueurs, profil et niveaux d’expérience.',
      'Tutoriel interactif, astuces et fiches des ultis.',
      'Support complet de la manette et touches personnalisables.',
      'Groupe entre amis avec code d’invitation, chat et liste d’amis.',
    ],
  },
];

/** The version the game is at. */
export const GAME_VERSION = (): string => CHANGELOG[0]?.version ?? '1.0';

/** Compares two "1.2" / "1.10.1" versions: negative when a is older. */
export const compareVersions = (a: string, b: string): number => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
};

/** The notes a player has not seen yet (newer than the last version they saw; all of them the first time). */
export const unseenNotes = (lastSeen: string | null, notes: readonly PatchNote[] = CHANGELOG): PatchNote[] =>
  notes.filter((note) => lastSeen === null || compareVersions(note.version, lastSeen) > 0);
