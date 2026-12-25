/** The stadiums: only the looks and the weather change, the pitch and the physics are the same everywhere. */
export type StadiumId = 'classic' | 'beach' | 'rooftop' | 'snow';

export const STADIUMS: readonly StadiumId[] = ['classic', 'beach', 'rooftop', 'snow'];

export const toStadiumId = (raw: unknown): StadiumId | null => STADIUMS.find((s) => s === raw) ?? null;

/**
 * The stadium with the most votes. On a tie, the host's vote decides if it is one of the leaders, then the usual
 * order. Without any vote: the classic stadium.
 */
export const electedStadium = (
  votes: Readonly<Record<string, StadiumId>>,
  hostId: string | null,
): StadiumId => {
  const counts = new Map<StadiumId, number>();
  for (const vote of Object.values(votes)) counts.set(vote, (counts.get(vote) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  if (most === 0) return 'classic';
  const hostVote = hostId === null ? undefined : votes[hostId];
  if (hostVote && counts.get(hostVote) === most) return hostVote;
  return STADIUMS.find((s) => counts.get(s) === most)!;
};
