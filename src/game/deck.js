
const SUITS = ["spades", "hearts", "diamonds", "clubs"];

const RANKS = [
  "A", "2", "3", "4", "5", "6", "7",
  "8", "9", "10", "J", "Q", "K"
];

export function createDeck(numberOfDecks = 1) {
  if (!Number.isInteger(numberOfDecks) || numberOfDecks < 1) {
    throw new Error("Number of decks must be at least 1.");
  }

  const cards = [];

  for (let deckNumber = 1; deckNumber <= numberOfDecks; deckNumber++) {

    // Generate 52 standard playing cards
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({
          id: `${deckNumber}-${suit}-${rank}`,
          deckNumber,
          suit,
          rank,
          type: "normal",
          isSpecialAce: suit === "spades" && rank === "A"
        });
      }
    }

    // Add black Joker
    cards.push({
      id: `${deckNumber}-black-joker`,
      deckNumber,
      suit: null,
      rank: "JOKER",
      color: "black",
      type: "joker"
    });

    // Add red Joker
    cards.push({
      id: `${deckNumber}-red-joker`,
      deckNumber,
      suit: null,
      rank: "JOKER",
      color: "red",
      type: "joker"
    });
  }

  return cards;
}
