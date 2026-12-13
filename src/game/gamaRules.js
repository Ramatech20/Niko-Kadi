
import { shuffleDeck } from "./shuffle";

import {
  canPlayMultipleCards,
  removePlayedCards,
  selectedCardsBelongToHand
} from "./multiCardPlay";

export const NORMAL_RANKS = ["4", "5", "6", "7", "9", "10"];

export function isNormalPlayable(card) {
  return (
    card?.type === "normal" &&
    NORMAL_RANKS.includes(card.rank)
  );
}

export function matchesTopCard(card, topCard) {
  if (!card || !topCard) return false;

  return (
    card.suit === topCard.suit ||
    card.rank === topCard.rank
  );
}

export function canPlayCards(cards, topCard, hand) {
  if (!selectedCardsBelongToHand(hand, cards)) {
    return false;
  }

  // Special cards will receive their own validation
  // when their full effects are connected.
  if (cards.some((card) => !isNormalPlayable(card))) {
    return false;
  }

  return canPlayMultipleCards(cards, topCard);
}

export function playCards(game, playerIndex, cards) {
  const player = game.players[playerIndex];
  const topCard = game.discardPile.at(-1);

  if (!player) {
    throw new Error("Player not found.");
  }

  if (!canPlayCards(cards, topCard, player.hand)) {
    throw new Error("Invalid card selection.");
  }

  const updatedPlayers = game.players.map((currentPlayer, index) => ({
    ...currentPlayer,
    hand:
      index === playerIndex
        ? removePlayedCards(currentPlayer.hand, cards)
        : [...currentPlayer.hand]
  }));

  return {
    ...game,
    players: updatedPlayers,
    discardPile: [...game.discardPile, ...cards]
  };
}

export function getNextPlayerIndex(game, steps = 1) {
  const count = game.players.length;

  if (count < 2) return 0;

  const next =
    game.currentPlayerIndex + game.direction * steps;

  return ((next % count) + count) % count;
}

export function recycleDiscardPile(game) {
  if (game.drawPile.length > 0) return game;

  // Keep the topmost card face up.
  if (game.discardPile.length <= 1) return game;

  const topCard = game.discardPile.at(-1);
  const recyclableCards = game.discardPile.slice(0, -1);

  return {
    ...game,
    drawPile: shuffleDeck(recyclableCards),
    discardPile: [topCard]
  };
}

export function drawCardFromPile(
  game,
  playerIndex = game.currentPlayerIndex
) {
  if (
    !Number.isInteger(playerIndex) ||
    playerIndex < 0 ||
    playerIndex >= game.players.length
  ) {
    throw new Error("Invalid player index.");
  }

  const availableGame = recycleDiscardPile(game);

  if (availableGame.drawPile.length === 0) {
    return {
      game: availableGame,
      card: null
    };
  }

  const drawnCard = availableGame.drawPile[0];

  const updatedPlayers = availableGame.players.map((player, index) => ({
    ...player,
    hand:
      index === playerIndex
        ? [...player.hand, drawnCard]
        : [...player.hand]
  }));

  return {
    game: {
      ...availableGame,
      players: updatedPlayers,
      drawPile: availableGame.drawPile.slice(1)
    },
    card: drawnCard
  };
}
