export const NAME_MIN = 3;
export const NAME_MAX = 16;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 128;

/** Letters (accents included), digits, and - _ . between them. */
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u;

/** What is wrong with a pseudo chosen at sign-up, or null when it is fine. */
export const nameProblem = (name: string): string | null => {
  if (name.length < NAME_MIN || name.length > NAME_MAX)
    return `Le pseudo doit faire entre ${NAME_MIN} et ${NAME_MAX} caractères.`;
  if (!NAME_PATTERN.test(name))
    return 'Le pseudo ne peut contenir que des lettres, des chiffres, et - _ . (sans espace).';
  return null;
};

export const passwordProblem = (password: string): string | null => {
  if (password.length < PASSWORD_MIN)
    return `Le mot de passe doit faire au moins ${PASSWORD_MIN} caractères.`;
  if (password.length > PASSWORD_MAX) return 'Le mot de passe est trop long.';
  return null;
};

/** The pseudo as typed, tidied (trimmed, composed accents). */
export const cleanName = (raw: unknown): string =>
  typeof raw === 'string' ? raw.trim().normalize('NFC') : '';

/** Two pseudos differing only by case ("Léa" and "léa") are the same account. */
export const nameKey = (name: string): string => name.normalize('NFKC').toLowerCase();
