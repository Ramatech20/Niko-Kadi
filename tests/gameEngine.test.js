import test from "node:test";
import assert from "node:assert/strict";
import { createDeck } from "../src/game/deck.js";
import {
  createGame,
  canPlayCard,
  validateCardSequence,
  drawCards,
  declareNikoKadi,
  penaltyValue,
  playCards
} from "../src/game/gameEngine.js";

test("deck contains 54 cards per deck with two Jokers", () => {
  const deck = createDeck(1);
  assert.equal(deck.length, 54);
  assert.equal(deck.filter((card) => card.type === "joker").length, 2);
  for (const suit of ["spades", "hearts", "diamonds", "clubs"]) {
    assert.equal(deck.filter((card) => card.suit === suit).length, 13);
  }
});

test("starting reference uses only permitted ranks", () => {
  const game = createGame({ playerCount: 2, deckCount: 1, handSize: 1 });
  assert.ok(["4", "5", "6", "7", "9", "10"].includes(game.activeRank));
  assert.equal(game.referenceCard.type, "normal");
});

test("ordinary cards match active suit or rank", () => {
  const game = createGame({ playerCount: 2, deckCount: 1, handSize: 1 });
  game.activeSuit = "hearts";
  game.activeRank = "4";
  assert.equal(canPlayCard({ id: "h", type: "normal", suit: "hearts", rank: "6" }, game), true);
  assert.equal(canPlayCard({ id: "d", type: "normal", suit: "diamonds", rank: "4" }, game), true);
  assert.equal(canPlayCard({ id: "x", type: "normal", suit: "clubs", rank: "8" }, game), false);
});

test("multiple cards require the same rank", () => {
  const game = createGame({ playerCount: 2, deckCount: 1, handSize: 1 });
  game.activeSuit = "hearts";
  game.activeRank = "4";
  const cards = [
    { id: "h", type: "normal", suit: "hearts", rank: "4" },
    { id: "d", type: "normal", suit: "diamonds", rank: "4" }
  ];
  assert.equal(validateCardSequence(cards, game), true);
  cards[1].rank = "5";
  assert.equal(validateCardSequence(cards, game), false);
});

test("question mode requires same-suit normal answers", () => {
  const game = createGame({ playerCount: 2, deckCount: 1, handSize: 1 });
  game.phase = "question";
  game.pendingQuestionSuit = "diamonds";
  assert.equal(canPlayCard({ type: "normal", suit: "diamonds", rank: "6" }, game), true);
  assert.equal(canPlayCard({ type: "normal", suit: "hearts", rank: "6" }, game), false);
});

test("2 and 3 punishment values are summed", () => {
  assert.equal(penaltyValue({ rank: "2" }), 2);
  assert.equal(penaltyValue({ rank: "3" }), 3);
  assert.equal(penaltyValue({ rank: "4" }), 0);
});

test("mixed punishment validates suit against the preceding card", () => {
  const game = createGame({ playerCount: 3, deckCount: 2, handSize: 1 });
  game.phase = "punishment";
  const valid = [
    { rank: "2", suit: "clubs" },
    { rank: "3", suit: "clubs" }
  ];
  const invalid = [
    { rank: "2", suit: "clubs" },
    { rank: "3", suit: "spades" }
  ];
  assert.equal(validateCardSequence(valid, game), true);
  assert.equal(validateCardSequence(invalid, game), false);
});

test("drawing clears and delivers the requested number of cards", () => {
  const game = createGame({ playerCount: 2, deckCount: 1, handSize: 1 });
  const before = game.players[0].hand.length;
  const result = drawCards(game, 0, 3);
  assert.equal(result.cards.length, 3);
  assert.equal(game.players[0].hand.length, before + 3);
});

test("Niko Kadi declaration is restricted to one remaining card", () => {
  const game = createGame({ playerCount: 2, deckCount: 1, handSize: 1 });
  game.players[0].hand = [{ id: "final", rank: "7", suit: "hearts", type: "normal" }];
  declareNikoKadi(game, 0);
  assert.equal(game.nikoDeclaration.playerId, "player-1");
  assert.equal(game.nikoDeclaration.remainingCardCount, 1);
});

test("multiple aces are rejected without changing the player's hand", () => {
  const game = createGame({ playerCount: 2, deckCount: 1, handSize: 2 });
  game.currentPlayerIndex = 0;
  game.phase = "normal";
  game.activeSuit = "hearts";
  game.activeRank = null;
  game.players[0].hand = [
    { id: "ace-hearts", rank: "A", suit: "hearts", type: "normal" },
    { id: "ace-spades", rank: "A", suit: "spades", type: "normal" }
  ];
  const before = game.players[0].hand.map((card) => card.id);

  assert.throws(
    () => playCards(game, 0, game.players[0].hand),
    /Only one ACE can be played at a time/
  );
  assert.deepEqual(game.players[0].hand.map((card) => card.id), before);
});
