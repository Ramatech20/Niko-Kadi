
const STARTING_CARD_RANKS = [
  "4", "5", "6", "7", "9", "10"
];

export function dealCards(deck, playerCount, cardsPerPlayer = 6) {
  if (!Number.isInteger(playerCount) || playerCount < 2) {
    throw new Error("At least two players are required.");
  }

  if (
    !Number.isInteger(cardsPerPlayer) ||
    cardsPerPlayer < 1 ||
    cardsPerPlayer > 6
  ) {
    throw new Error("Hand size must be between 1 and 6.");
  }

  const requiredCards = playerCount * cardsPerPlayer + 1;

  if (deck.length < requiredCards) {
    throw new Error("Not enough cards for this game.");
  }

  // Find a valid starting card.
  const startingCardIndex = deck.findIndex(
    (card) =>
      card.type === "normal" &&
      STARTING_CARD_RANKS.includes(card.rank)
  );

  if (startingCardIndex === -1) {
    throw new Error(
      "No valid starting card found. Please shuffle and try again."
    );
  }

  // Remove the starting card before dealing.
  const startingCard = deck[startingCardIndex];

  const remainingDeck = [
    ...deck.slice(0, startingCardIndex),
    ...deck.slice(startingCardIndex + 1)
  ];

  const players = Array.from(
    { length: playerCount },
    (_, index) => ({
      id: `player-${index + 1}`,
      name: `Player ${index + 1}`,
      hand: []
    })
  );

  let cardIndex = 0;

  // Deal cards one at a time to each player.
  for (let round = 0; round < cardsPerPlayer; round++) {
    for (const player of players) {
      player.hand.push(remainingDeck[cardIndex]);
      cardIndex++;
    }
  }

  // Remaining cards form the drawing pile.
  const drawPile = remainingDeck.slice(cardIndex);

  return {
    players,
    startingCard,
    drawPile,
    discardPile: [startingCard],
    currentPlayerIndex: 0,
    direction: 1,
    status: "playing"
  };
}
