/**
 * Pure Teen Patti 3-Card Hand Evaluator & Deck Utilities
 * Ranks: Trail (6) > Pure Sequence (5) > Sequence (4) > Color (3) > Pair (2) > High Card (1)
 */

export const SUITS = [
  { key: "spades", symbol: "\u2660", isRed: false },
  { key: "hearts", symbol: "\u2665", isRed: true },
  { key: "diamonds", symbol: "\u2666", isRed: true },
  { key: "clubs", symbol: "\u2663", isRed: false },
];

export const RANKS = [
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5" },
  { value: 6, label: "6" },
  { value: 7, label: "7" },
  { value: 8, label: "8" },
  { value: 9, label: "9" },
  { value: 10, label: "10" },
  { value: 11, label: "J" },
  { value: 12, label: "Q" },
  { value: 13, label: "K" },
  { value: 14, label: "A" },
];

/**
 * Create and Fisher-Yates shuffle a standard 52-card deck.
 * Uses crypto.getRandomValues when available.
 */
export function createShuffledDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        rank: rank.value,
        label: rank.label,
        suit: suit.key,
        symbol: suit.symbol,
        isRed: suit.isRed,
      });
    }
  }

  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function randomInt(max) {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Check if 3 sorted descending rank values form a Teen Patti sequence.
 * Returns sequence strength score (higher = stronger), or 0 if not a sequence.
 * Order in Teen Patti Gold: A-K-Q (14) > A-2-3 (13) > K-Q-J (12) > ... > 4-3-2 (3)
 */
function getSequenceStrength(descValues) {
  const [a, b, c] = descValues;
  if (a === 14 && b === 13 && c === 12) return 14; // A-K-Q
  if (a === 14 && b === 3 && c === 2) return 13;  // A-2-3
  if (a - b === 1 && b - c === 1) return a === 13 ? 12 : a; // K-Q-J down to 4-3-2
  return 0;
}

/**
 * Evaluate a 3-card Teen Patti hand.
 * @param {Array<{rank: number, suit: string}>} cards
 */
export function evaluateHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 3) {
    throw new Error("Teen Patti hand must contain exactly 3 cards.");
  }

  const values = cards.map((c) => c.rank).sort((a, b) => b - a);
  const sameSuit = cards[0].suit === cards[1].suit && cards[1].suit === cards[2].suit;
  const seqStrength = getSequenceStrength(values);

  // 1. Trail / Trio
  if (values[0] === values[1] && values[1] === values[2]) {
    return {
      category: 6,
      name: "Trail",
      tiebreakers: [values[0]],
    };
  }

  // 2. Pure Sequence
  if (sameSuit && seqStrength > 0) {
    return {
      category: 5,
      name: "Pure Seq",
      tiebreakers: [seqStrength],
    };
  }

  // 3. Sequence (Run)
  if (seqStrength > 0) {
    return {
      category: 4,
      name: "Sequence",
      tiebreakers: [seqStrength],
    };
  }

  // 4. Color (Flush)
  if (sameSuit) {
    return {
      category: 3,
      name: "Color",
      tiebreakers: values,
    };
  }

  // 5. Pair
  if (values[0] === values[1] || values[1] === values[2]) {
    const pairRank = values[1];
    const kicker = values[0] === values[1] ? values[2] : values[0];
    return {
      category: 2,
      name: "Pair",
      tiebreakers: [pairRank, kicker],
    };
  }

  // 6. High Card
  return {
    category: 1,
    name: "High Card",
    tiebreakers: values,
  };
}

/**
 * Compare two evaluated hands.
 * @returns {number} >0 if handA wins, <0 if handB wins, 0 on exact tie
 */
export function compareEvaluatedHands(handA, handB) {
  if (handA.category !== handB.category) {
    return handA.category - handB.category;
  }
  const len = Math.max(handA.tiebreakers.length, handB.tiebreakers.length);
  for (let i = 0; i < len; i++) {
    const diff = (handA.tiebreakers[i] || 0) - (handB.tiebreakers[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Deal 3 hands for red, blue, green with a guaranteed unique winner (re-deals if top tie).
 */
export function dealRoundHands() {
  for (let attempt = 0; attempt < 15; attempt++) {
    const deck = createShuffledDeck();
    const seats = {
      red: { cards: deck.slice(0, 3), eval: null },
      blue: { cards: deck.slice(3, 6), eval: null },
      green: { cards: deck.slice(6, 9), eval: null },
    };
    seats.red.eval = evaluateHand(seats.red.cards);
    seats.blue.eval = evaluateHand(seats.blue.cards);
    seats.green.eval = evaluateHand(seats.green.cards);

    const ranked = ["red", "blue", "green"]
      .map((seat) => ({ seat, eval: seats[seat].eval }))
      .sort((a, b) => compareEvaluatedHands(b.eval, a.eval));

    if (compareEvaluatedHands(ranked[0].eval, ranked[1].eval) > 0) {
      return {
        winner: ranked[0].seat,
        seats,
      };
    }
  }

  // Fallback if 15 consecutive exact ties ever occurred
  const deck = createShuffledDeck();
  const seats = {
    red: { cards: deck.slice(0, 3), eval: evaluateHand(deck.slice(0, 3)) },
    blue: { cards: deck.slice(3, 6), eval: evaluateHand(deck.slice(3, 6)) },
    green: { cards: deck.slice(6, 9), eval: evaluateHand(deck.slice(6, 9)) },
  };
  const winner = ["red", "blue", "green"].sort(
    (a, b) => compareEvaluatedHands(seats[b].eval, seats[a].eval)
  )[0];
  return { winner, seats };
}
