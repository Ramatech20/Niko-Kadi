import { createDeck } from "./deck.js";
import { shuffleDeck } from "./shuffle.js";

export const SUITS = ["spades", "hearts", "diamonds", "clubs"];

function nextIndex(game, steps = 1) {
  const count = game.players.length;
  const direction = game.direction || 1;
  return ((game.currentPlayerIndex + direction * steps) % count + count) % count;
}

export function createGame({ playerCount = 4, deckCount = 2, handSize = 6, names = [] } = {}) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 8) {
    throw new Error("Player count must be between 2 and 8.");
  }
  if (!Number.isInteger(deckCount) || deckCount < 1 || deckCount > 6) {
    throw new Error("Deck count must be between 1 and 6.");
  }
  if (!Number.isInteger(handSize) || handSize < 1 || handSize > 6) {
    throw new Error("Hand size must be between 1 and 6.");
  }

  const deck = shuffleDeck(createDeck(deckCount));
  const startingRanks = ["4", "5", "6", "7", "9", "10"];
  const startingIndex = deck.findIndex((card) =>
    card.type === "normal" && startingRanks.includes(card.rank)
  );
  if (startingIndex < 0) throw new Error("No valid starting card.");

  const referenceCard = deck[startingIndex];
  const remaining = deck.filter((_, index) => index !== startingIndex);
  const players = Array.from({ length: playerCount }, (_, index) => ({
    id: `player-${index + 1}`,
    name: names[index]?.trim() || `Player ${index + 1}`,
    isHuman: index === 0,
    hand: []
  }));

  let position = 0;
  for (let round = 0; round < handSize; round++) {
    for (const player of players) {
      player.hand.push(remaining[position++]);
    }
  }

  return {
    players,
    drawPile: remaining.slice(position),
    discardPile: [referenceCard],
    activeSuit: referenceCard.suit,
    activeRank: referenceCard.rank,
    referenceCard,
    currentPlayerIndex: 0,
    direction: 1,
    phase: "normal",
    pendingQuestionSuit: null,
    pendingAceRequest: null,
    pendingPunishment: 0,
    lastPunishmentCard: null,
    nikoDeclaration: null,
    cardlessPlayerId: null,
    winner: null,
    status: "playing",
    message: "Game started"
  };
}

export function recycleDiscardPile(game) {
  if (game.drawPile.length > 0 || game.discardPile.length <= 1) return game;
  const top = game.discardPile.at(-1);
  return {
    ...game,
    drawPile: shuffleDeck(game.discardPile.slice(0, -1)),
    discardPile: [top]
  };
}

export function penaltyValue(card) {
  if (card?.rank === "2") return 2;
  if (card?.rank === "3") return 3;
  if (card?.type === "joker") return 5;
  return 0;
}

export function getCardLabel(card) {
  if (card.type === "joker") return `${card.color} Joker`;
  const symbols = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
  return `${card.rank}${symbols[card.suit]}`;
}

export function canPlayCard(card, game) {
  if (!card) return false;

  if (game.phase === "punishment") {
    return card.rank === "A" || penaltyValue(card) > 0;
  }

  if (game.phase === "ace-request") {
    const request = game.pendingAceRequest;
    if (card.rank === "A") return true;
    if (request?.rank && card.rank !== request.rank) return false;
    if (request?.suit && card.suit !== request.suit) return false;
    return true;
  }

  if (game.phase === "question") {
    if (card.rank === "A") return true;
    if (card.rank === "2" || card.rank === "3") return false;
    if (["8", "Q"].includes(card.rank)) return card.suit === game.pendingQuestionSuit;
    return card.type === "normal" && card.suit === game.pendingQuestionSuit;
  }

  if (card.rank === "A" || card.type === "joker") return true;
  return card.suit === game.activeSuit || card.rank === game.activeRank;
}

export function validateCardSequence(cards, game) {
  if (!Array.isArray(cards) || cards.length === 0) return false;

  if (game.phase === "punishment") {
    if (!cards.every((card) => card.rank === "A" || penaltyValue(card) > 0)) return false;
    if (cards.some((card) => card.rank === "A")) {
      return cards.length === 1;
    }
    return cards.every((card, index) =>
      index === 0
        ? true
        : card.suit === cards[index - 1].suit
    );
  }

  if (cards.some((card, index) =>
    index > 0 && card.rank !== cards[0].rank)) {
    return false;
  }

  if (!canPlayCard(cards[0], game)) return false;
  return cards.every((card, index) =>
    index === 0 || card.rank === cards[0].rank
  );
}

function removeCards(player, cards) {
  const ids = new Set(cards.map((card) => card.id));
  player.hand = player.hand.filter((card) => !ids.has(card.id));
}

export function declareNikoKadi(game, playerIndex) {
  const player = game.players[playerIndex];
  if (!player || playerIndex !== game.currentPlayerIndex) {
    throw new Error("Only the current player can declare Niko Kadi.");
  }
  if (game.status !== "playing") throw new Error("The game is over.");
  if (player.hand.length !== 1) {
    throw new Error("Niko Kadi can only be declared with one card remaining.");
  }

  game.nikoDeclaration = {
    playerId: player.id,
    remainingCardCount: player.hand.length,
    expectedPlay: player.hand[0].id,
    defensiveStatus: "active"
  };
  game.phase = "niko-defence";
  game.message = `${player.name} declared Niko Kadi.`;
  return game;
}

export function drawCards(game, playerIndex, count = 1) {
  let available = recycleDiscardPile(game);
  if (available.drawPile.length === 0) {
    return { game: available, cards: [] };
  }

  const actualCount = Math.min(count, available.drawPile.length);
  const cards = available.drawPile.slice(0, actualCount);
  available.drawPile = available.drawPile.slice(actualCount);
  available.players[playerIndex].hand.push(...cards);
  return { game: available, cards };
}

export function playCards(game, playerIndex, cards) {
  if (game.status !== "playing") throw new Error("The game is over.");
  if (playerIndex !== game.currentPlayerIndex) throw new Error("It is not your turn.");

  const player = game.players[playerIndex];
  const ids = new Set(cards.map((card) => card.id));
  if (cards.length === 0 || cards.some((card) => !player.hand.some((held) => held.id === card.id))) {
    throw new Error("Selected cards are not in the player's hand.");
  }
  if (new Set(ids).size !== cards.length) throw new Error("Duplicate card selection.");
  if (!validateCardSequence(cards, game)) throw new Error("Invalid card sequence.");
  if (cards[0].rank === "A" && cards.length > 1) {
    throw new Error("Only one ACE can be played at a time.");
  }

  removeCards(player, cards);
  game.discardPile.push(...cards);

  const first = cards[0];
  const punishments = cards.reduce((total, card) => total + penaltyValue(card), 0);

  if (game.phase === "punishment" && punishments > 0) {
    game.pendingPunishment += punishments;
    game.lastPunishmentCard = first;
    game.phase = "punishment";
    game.currentPlayerIndex = nextIndex(game);
    game.message = `${player.name} added ${punishments} cards to the punishment.`;
  } else if (first.rank === "A") {
    game.pendingPunishment = 0;
    if (game.phase === "ace-request") {
      game.pendingAceRequest = { rank: null, suit: first.suit };
    } else {
      game.pendingAceRequest = null;
    }
    game.pendingQuestionSuit = null;
    game.activeSuit = first.suit;
    game.activeRank = null;
    game.phase = "normal";

    if (first.suit === "spades" && first.isSpecialAce) {
      game.phase = "ace-request";
      game.pendingAceRequest = { choosingPlayerId: player.id, rank: null, suit: null };
      game.message = `${player.name} played A♠ and must request a rank and suit.`;
    } else {
      game.currentPlayerIndex = nextIndex(game);
    }
  } else if (punishments > 0) {
    game.pendingPunishment = (game.pendingPunishment || 0) + punishments;
    game.lastPunishmentCard = cards.at(-1);
    game.phase = "punishment";
    game.currentPlayerIndex = nextIndex(game);
  } else if (first.rank === "J") {
    const skipped = cards.length;
    game.activeSuit = first.suit;
    game.activeRank = first.rank;
    game.phase = "normal";
    game.currentPlayerIndex = nextIndex(game, skipped + 1);
  } else if (first.rank === "K") {
    game.direction *= -1;
    game.activeSuit = first.suit;
    game.activeRank = first.rank;
    game.phase = "normal";
    game.currentPlayerIndex = nextIndex(game);
  } else if (first.rank === "8" || first.rank === "Q") {
    game.pendingQuestionSuit = cards.at(-1).suit;
    game.activeSuit = game.pendingQuestionSuit;
    game.activeRank = first.rank;
    game.phase = "question";
  } else {
    game.activeSuit = cards.at(-1).suit;
    game.activeRank = cards.at(-1).rank;
    game.phase = "normal";
    game.currentPlayerIndex = nextIndex(game);
  }

  if (player.hand.length === 0) {
    if (game.nikoDeclaration?.playerId === player.id) {
      game.winner = player.id;
      game.status = "finished";
      game.phase = "game-over";
    } else {
      game.cardlessPlayerId = player.id;
      game.phase = "cardless";
      const result = drawCards(game, playerIndex, 1);
      game = result.game;
      const drawn = result.cards[0];
      if (drawn && canPlayCard(drawn, game)) {
        game.winner = player.id;
        game.status = "finished";
        game.phase = "game-over";
      } else {
        game.cardlessPlayerId = null;
        game.phase = "normal";
        game.currentPlayerIndex = nextIndex(game);
      }
    }
  }

  return game;
}

