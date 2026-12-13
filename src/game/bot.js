import {
  ACE_REQUEST_RANKS,
  SUITS,
  canPlayCard,
  chooseAceRequest,
  cloneGame,
  declareNikoKadi,
  drawForCurrent,
  isChoosingAceRequest,
  playCards,
  validateCardSequence
} from "./gameEngine.js";

// Lower score = preferred. Keeps strong cards (A, 8/Q) for when they matter.
function cardScore(card, game) {
  if (game.phase === "punishment") return card.rank === "A" ? 9 : 0;
  if (card.rank === "A") return 9;
  if (["2", "3"].includes(card.rank) || card.type === "joker") return 2;
  if (["J", "K"].includes(card.rank)) return 3;
  if (["8", "Q"].includes(card.rank)) return 4;
  return 0;
}

function chooseCards(hand, game) {
  const playable = hand
    .filter((card) => canPlayCard(card, game))
    .sort((a, b) => cardScore(a, game) - cardScore(b, game));
  const best = playable[0];
  if (!best) return null;
  if (best.rank === "A") return [best];

  let group = [best, ...hand.filter((c) => c.id !== best.id && c.rank === best.rank)];
  // Never empty the hand by accident: going out needs a Niko Kadi declaration,
  // which is only possible while holding exactly one card.
  if (group.length === hand.length && group.length > 1) group = group.slice(0, -1);
  return validateCardSequence(group, game) ? group : [best];
}

function pickRequest(hand) {
  const wanted = hand.find((c) => c.type === "normal" && ACE_REQUEST_RANKS.includes(c.rank));
  return wanted
    ? { rank: wanted.rank, suit: wanted.suit }
    : { rank: "7", suit: SUITS[Math.floor(Math.random() * SUITS.length)] };
}

function passTurnSafely(source) {
  const game = cloneGame(source);
  try {
    return drawForCurrent(game).game;
  } catch {
    game.phase = "normal";
    game.pendingAceRequest = null;
    game.pendingQuestionSuit = null;
    game.pendingPunishment = 0;
    const count = game.players.length;
    game.currentPlayerIndex =
      ((game.currentPlayerIndex + game.direction) % count + count) % count;
    return game;
  }
}

/**
 * Plays ONE complete computer turn and returns a NEW game object.
 * Never throws and always changes the game, so the UI cannot get stuck.
 */
export function takeBotTurn(source) {
  if (source.status !== "playing") return source;

  try {
    const game = cloneGame(source);
    const index = game.currentPlayerIndex;
    const player = game.players[index];

    if (isChoosingAceRequest(game, player.id)) {
      return chooseAceRequest(game, index, pickRequest(player.hand));
    }

    const cards = chooseCards(player.hand, game);
    if (!cards) return drawForCurrent(game).game;

    if (player.hand.length === 1) declareNikoKadi(game, index);
    return playCards(game, index, cards);
  } catch {
    return passTurnSafely(source);
  }
}