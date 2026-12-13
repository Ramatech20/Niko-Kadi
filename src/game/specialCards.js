
export const NORMAL_RANKS = ["4", "5", "6", "7", "9", "10"];

export function isSpecialCard(card) {
  if (!card) return false;

  return (
    card.type === "joker" ||
    ["A", "2", "3", "8", "J", "Q", "K"].includes(card.rank)
  );
}

export function getSpecialCardRule(card) {
  if (!card) return null;

  if (card.type === "joker") {
    return {
      name: `${card.color} Joker`,
      effect: "punishment",
      punishment: 5,
      allowedSuits:
        card.color === "red"
          ? ["hearts", "diamonds"]
          : ["spades", "clubs"]
    };
  }

  if (card.rank === "A" && card.suit === "spades") {
    return {
      name: "Ace of Spades",
      effect: "special-ace",
      additionalEffect: "request-card"
    };
  }

  const rules = {
    A: {
      name: "Ace",
      effect: "wild-and-cancel"
    },
    2: {
      name: "Two",
      effect: "punishment",
      punishment: 2
    },
    3: {
      name: "Three",
      effect: "punishment",
      punishment: 3
    },
    8: {
      name: "Eight",
      effect: "question"
    },
    J: {
      name: "Jack",
      effect: "skip"
    },
    Q: {
      name: "Queen",
      effect: "question"
    },
    K: {
      name: "King",
      effect: "reverse"
    }
  };

  return rules[card.rank] || null;
}

export function isEligibleQuestionAnswer(card, questionCard) {
  if (!card || !questionCard) return false;

  return (
    card.type === "normal" &&
    NORMAL_RANKS.includes(card.rank) &&
    card.suit === questionCard.suit
  );
}

export function getJokerAllowedSuits(color) {
  return color === "red"
    ? ["hearts", "diamonds"]
    : ["spades", "clubs"];
}
