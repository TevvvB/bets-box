import type { Side } from "./payout";

const STAKE_EVENTS = new Set(["staked", "raised"]);

/** Names, sides, and amounts of stakes stay hidden until the market is settled, cancelled, or void. */
export function stakesArePublic(status: string, settledOutcome: string | null): boolean {
  return status === "settled" || status === "cancelled" || settledOutcome === "void";
}

export type StakeIdentity = {
  userId: string;
  name: string;
  side: Side;
  amount: number;
};

export type VisibleStake = {
  userId: string;
  name: string;
  side: Side | null;
  amount: number | null;
  self: boolean;
};

export function visibleStake(stake: StakeIdentity, viewerId: string | null, revealed: boolean): VisibleStake {
  const self = viewerId !== null && stake.userId === viewerId;
  if (revealed || self) {
    return { userId: stake.userId, name: stake.name, side: stake.side, amount: stake.amount, self };
  }
  return { userId: "", name: "Anonymous", side: null, amount: null, self: false };
}

export function redactAuditActor(
  event: { type: string; actorId: string | null; actor: string; payload: Record<string, unknown> },
  viewerId: string | null,
  revealed: boolean,
): { actor: string; payload: Record<string, unknown> } {
  const own = viewerId !== null && event.actorId === viewerId;
  if (revealed || own) return { actor: event.actor, payload: event.payload };
  if (STAKE_EVENTS.has(event.type)) return { actor: "A staker", payload: {} };
  if (event.type === "created") {
    const { stake: _stake, ...rest } = event.payload;
    return { actor: event.actor, payload: rest };
  }
  return { actor: event.actor, payload: event.payload };
}
