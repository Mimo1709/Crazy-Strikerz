/**
 * Balancing the ultis from measured data: plays hundreds of bot-against-bot matches on the server and saves
 * every ulti's win rate and goals within 5 s to balance/simulation.json (served at /balance, shown in the game).
 *
 *   npm run simulate -w server              (300 matches of 2v2 and 300 of 3v3)
 *   npm run simulate -w server -- 50        (a quick check)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { simulate } from '../src/balance/simulate.ts';

const matches = Number(process.argv[2] ?? 300);
const started = Date.now();
const results = (['2v2', '3v3'] as const).map((mode) =>
  simulate({
    matches,
    mode,
    onMatch: (done) => {
      if (done % 25 === 0) process.stdout.write(`${mode} : ${done}/${matches}\n`);
    },
  }),
);
const out = new URL('../balance/simulation.json', import.meta.url);
await mkdir(new URL('.', out), { recursive: true });
await writeFile(out, `${JSON.stringify({ at: new Date().toISOString(), results }, null, 2)}\n`);
for (const result of results) {
  console.log(`\n${result.mode} — ${result.matches} matchs de ${result.duration} s`);
  console.table(
    Object.fromEntries(
      Object.entries(result.ultis).map(([kind, u]) => [
        kind,
        {
          utilisations: u.uses,
          'buts ≤ 5 s': `${Math.round(u.goalRate * 100)} %`,
          victoires: `${Math.round(u.winRate * 100)} %`,
        },
      ]),
    ),
  );
}
console.log(`\nFini en ${Math.round((Date.now() - started) / 1000)} s.`);
