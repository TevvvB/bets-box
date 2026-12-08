import { SENTIMENT_MIN_COUNTED_VOTES } from "./rules";

export type VoteChoice = "yes" | "no" | "void" | "not_yet";

export type CountedVotes = {
  yes: number;
  no: number;
  void: number;
  notYet: number;
};

export type SentimentOutcome = "yes" | "no" | "void" | "not_yet";

/** Latest vote per user. Stakers are not counted. */
export function countSentimentVotes(
  votes: { userId: string; choice: VoteChoice; at: Date }[],
  stakerIds: ReadonlySet<string>,
): CountedVotes {
  const sorted = [...votes].sort((a, b) => {
    const time = a.at.getTime() - b.at.getTime();
    if (time !== 0) return time;
    return a.userId.localeCompare(b.userId);
  });
  const latest = new Map<string, (typeof votes)[number]>();
  for (const vote of sorted) latest.set(vote.userId, vote);

  const tallies: CountedVotes = { yes: 0, no: 0, void: 0, notYet: 0 };
  for (const vote of latest.values()) {
    if (stakerIds.has(vote.userId)) continue;
    if (vote.choice === "not_yet") tallies.notYet += 1;
    else tallies[vote.choice] += 1;
  }
  return tallies;
}

/**
 * `earlyClaim` is true only when Not yet is still a legal result
 * (the vote closes before resolution). Ties and a short count settle void.
 */
export function sentimentResult(
  votes: CountedVotes,
  options: { earlyClaim: boolean },
): SentimentOutcome {
  const choices: { count: number; outcome: SentimentOutcome }[] = [
    { count: votes.yes, outcome: "yes" },
    { count: votes.no, outcome: "no" },
    { count: votes.void, outcome: "void" },
  ];
  if (options.earlyClaim) {
    choices.push({ count: votes.notYet, outcome: "not_yet" });
  }
  const counted = choices.reduce((sum, choice) => sum + choice.count, 0);
  if (counted < SENTIMENT_MIN_COUNTED_VOTES) return "void";
  const top = Math.max(...choices.map((choice) => choice.count));
  const leaders = choices.filter((choice) => choice.count === top);
  if (leaders.length !== 1) return "void";
  return leaders[0].outcome;
}
