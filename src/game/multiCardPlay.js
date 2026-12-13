
export function selectedCardsBelongToHand(hand, selectedCards) {
  if (!Array.isArray(hand) || !Array.isArray(selectedCards)) {
    return false;
  }

  if (selectedCards.length === 0) return false;

  const handIds = new Set(hand.map((card) => card.id));
  const selectedIds = selectedCards.map((card) => card.id);

  return (
    selectedIds.every((id) => handIds.has(id)) &&
    new Set(selectedIds).size === selectedIds.length
  );
}

export function canPlayMultipleCards(cards, topCard) {
  if (!Array.isArray(cards) || cards.length === 0 || !topCard) {
    return false;
  }

  // Every card in a multi-card play must have the same rank.
  const rank = cards[0].rank;

  if (!cards.every((card) => card.rank === rank)) {
    return false;
  }

  // At least one card must match the current top card.
  return cards.some(
    (card) =>
      card.suit === topCard.suit ||
      card.rank === topCard.rank
  );
}

export function removePlayedCards(hand, cardsToPlay) {
  const playedIds = new Set(cardsToPlay.map((card) => card.id));

  return hand.filter((card) => !playedIds.has(card.id));
}
