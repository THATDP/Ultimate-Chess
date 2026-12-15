export interface PairingPlayer {
  id: number;
  playerId: number;
  score: number;
  eliminated: boolean;
  hadBye: boolean;
}

export interface PreviousPairing {
  whiteId: number;
  blackId: number | null;
}

export type TournamentFormat = "elim" | "swiss";
export type Pair = [whiteId: number, blackId: number | null];

/** Pure pairing planner shared by the Node and Supabase Edge API implementations. */
export function planTournamentRound(
  format: TournamentFormat,
  participants: PairingPlayer[],
  previous: PreviousPairing[],
  elos: Map<number, number>,
  random: () => number = Math.random,
): Pair[] {
  let pool = participants.filter((player) => !player.eliminated).map((player) => ({ ...player }));
  const pairs: Pair[] = [];

  if (format === "elim") {
    for (let i = pool.length - 1; i > 0; i--) {
      const candidate = Math.min(i, Math.max(0, Math.floor(random() * (i + 1))));
      [pool[i], pool[candidate]] = [pool[candidate], pool[i]];
    }
    for (let i = 0; i < pool.length; i += 2) {
      pairs.push([pool[i].playerId, pool[i + 1]?.playerId ?? null]);
    }
    return pairs;
  }

  const met = new Set(previous
    .filter((match): match is PreviousPairing & { blackId: number } => match.blackId !== null)
    .map((match) => [match.whiteId, match.blackId].sort((a, b) => a - b).join("-")));
  pool.sort((a, b) => b.score - a.score
    || (elos.get(b.playerId) ?? 0) - (elos.get(a.playerId) ?? 0)
    || a.playerId - b.playerId);

  let rest = [...pool];
  if (rest.length % 2) {
    const bye = [...rest].reverse().find((player) => !player.hadBye) ?? rest[rest.length - 1];
    rest = rest.filter((player) => player.id !== bye.id);
    pairs.push([bye.playerId, null]);
  }

  while (rest.length) {
    const first = rest.shift()!;
    let index = rest.findIndex((second) => !met.has([first.playerId, second.playerId].sort((a, b) => a - b).join("-")));
    if (index < 0) index = 0;
    const [second] = rest.splice(index, 1);
    pairs.push([first.playerId, second.playerId]);
  }
  return pairs;
}
