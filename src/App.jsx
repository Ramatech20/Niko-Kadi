import { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  createGame,
  declareNikoKadi,
  drawCards,
  playCards,
  canPlayCard,
  getCardLabel
} from "./game/gameEngine";
import "./App.css";

const SUIT_SYMBOLS = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };

function PlayingCard({ card, selected, onClick, disabled }) {
  if (!card) return null;
  const red = card.suit === "hearts" || card.suit === "diamonds" || card.color === "red";
  if (card.hidden) return <div className="card-back"><div className="card-back-inner">NK</div></div>;
  return (
    <button
      type="button"
      className={`playing-card ${red ? "red-card" : "black-card"} ${selected ? "selected-card" : ""}`}
      onClick={onClick}
      disabled={disabled}
      title={getCardLabel(card)}
    >
      {card.type === "joker" ? (
        <div className="joker-content"><span>★</span><strong>JOKER</strong><span>★</span></div>
      ) : (
        <>
          <span className="card-corner">{card.rank}{SUIT_SYMBOLS[card.suit]}</span>
          <span className="card-center">{SUIT_SYMBOLS[card.suit]}</span>
          <span className="card-bottom">{card.rank}{SUIT_SYMBOLS[card.suit]}</span>
        </>
      )}
    </button>
  );
}

export default function App() {
  const [mode, setMode] = useState("solo");
  const [playerCount, setPlayerCount] = useState(4);
  const [deckCount, setDeckCount] = useState(2);
  const [handSize, setHandSize] = useState(6);
  const [humanName, setHumanName] = useState("Player 1");
  const [names, setNames] = useState(["Player 1", "Player 2", "Player 3", "Player 4"]);
  const [game, setGame] = useState(null);
  const [selected, setSelected] = useState([]);
  const [message, setMessage] = useState("");
  const [chatOpen, setChatOpen] = useState(true);
  const [chat, setChat] = useState([]);
  const [chatText, setChatText] = useState("");
  const socketRef = useRef(null);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");

  const currentPlayer = game?.players?.[game.currentPlayerIndex];
  const topCard = game?.discardPile?.at(-1);

  useEffect(() => {
    if (mode !== "online") return;
    const client = io(import.meta.env.VITE_SERVER_URL || "http://localhost:3001");
    client.on("game-state", setGame);
    client.on("room-chat", setChat);
    client.on("game-error", setMessage);
    socketRef.current = client;
    return () => client.disconnect();
  }, [mode]);

  useEffect(() => {
    if (!game || game.status === "finished") return;
    if (mode !== "solo") return;
    const player = game.players[game.currentPlayerIndex];
    if (player.isHuman) return;

    const timer = setTimeout(() => {
      try {
        let next = structuredClone(game);
        if (next.phase === "ace-request") {
          const requestedCard = player.hand.find((card) =>
            card.rank !== "A" && card.rank !== "2" && card.rank !== "3"
          ) || player.hand[0];
          next.pendingAceRequest = requestedCard
            ? { rank: requestedCard.rank, suit: requestedCard.suit }
            : { rank: null, suit: null };
          next.phase = "ace-request";
          next.currentPlayerIndex =
            ((next.currentPlayerIndex + next.direction) % next.players.length +
              next.players.length) % next.players.length;
          setGame(next);
          setMessage(`${player.name} made an ace request.`);
          return;
        }

        const playable = player.hand.find((card) => canPlayCard(card, next));
        if (playable) {
          const sameRank = player.hand.filter((card) =>
            card.rank === playable.rank && canPlayCard(card, next)
          );
          try {
            setGame(playCards(next, next.currentPlayerIndex, sameRank));
          } catch {
            setGame(playCards(next, next.currentPlayerIndex, [playable]));
          }
        } else {
          const count = next.phase === "punishment"
            ? next.pendingPunishment
            : 1;
          const result = drawCards(next, next.currentPlayerIndex, count);
          result.game.pendingPunishment = 0;
          result.game.phase = "normal";
          result.game.currentPlayerIndex =
            ((result.game.currentPlayerIndex + result.game.direction) % result.game.players.length +
              result.game.players.length) % result.game.players.length;
          setGame(result.game);
          setMessage(`${player.name} drew ${count} card${count === 1 ? "" : "s"}.`);
        }
      } catch {
        const fallback = structuredClone(game);
        const count = fallback.phase === "punishment" ? fallback.pendingPunishment : 1;
        const result = drawCards(fallback, fallback.currentPlayerIndex, count);
        result.game.pendingPunishment = 0;
        result.game.phase = "normal";
        result.game.currentPlayerIndex =
          ((result.game.currentPlayerIndex + result.game.direction) % result.game.players.length +
            result.game.players.length) % result.game.players.length;
        setGame(result.game);
        setMessage(`${player.name} could not play and drew ${count} card${count === 1 ? "" : "s"}.`);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [game, mode]);

  function updateName(index, value) {
    setNames((old) => old.map((name, i) => i === index ? value : name));
  }

  function startLocalGame() {
    try {
      const localNames = mode === "solo"
        ? [humanName, ...Array.from({ length: playerCount - 1 }, (_, i) => `Computer ${i + 1}`)]
        : names.slice(0, playerCount);
      const next = createGame({
        playerCount,
        deckCount,
        handSize,
        names: localNames
      });
      next.players = next.players.map((player, index) => ({
        ...player,
        isHuman: mode === "local" ? true : index === 0
      }));
      setGame(next);
      setSelected([]);
      setMessage("Match the active suit or rank.");
    } catch (error) {
      setMessage(error.message);
    }
  }

  function createOnlineRoom() {
    if (!socketRef.current) return;
    socketRef.current.emit("create-room", {
      name: humanName,
      playerCount,
      deckCount,
      handSize
    }, (reply) => {
      if (reply.ok) setRoomCode(reply.code);
      else setMessage(reply.message);
    });
  }

  function joinOnlineRoom() {
    if (!socketRef.current) return;
    socketRef.current.emit("join-room", { code: joinCode, name: humanName }, (reply) => {
      if (reply.ok) setRoomCode(reply.code);
      else setMessage(reply.message);
    });
  }

  function startOnlineGame() {
    if (!socketRef.current || !roomCode) return;
    socketRef.current.emit("start-room", { code: roomCode });
  }

  function toggleCard(cardId) {
    setSelected((old) => old.includes(cardId)
      ? old.filter((id) => id !== cardId)
      : [...old, cardId]);
  }

  function playSelected() {
    if (!game || !currentPlayer || selected.length === 0) return;
    if (mode === "online") {
      socketRef.current?.emit("play-cards", { code: roomCode, cardIds: selected });
      setSelected([]);
      return;
    }
    if (!currentPlayer.isHuman) return;
    try {
      const cards = currentPlayer.hand.filter((card) => selected.includes(card.id));
      setGame(playCards(game, game.currentPlayerIndex, cards));
      setSelected([]);
    } catch (error) {
      setMessage(error.message);
    }
  }

  function draw() {
    if (!game) return;
    if (mode === "online") {
      socketRef.current?.emit("draw-card", { code: roomCode });
      return;
    }
    try {
      const count = game.phase === "punishment" ? game.pendingPunishment : 1;
      const result = drawCards(game, game.currentPlayerIndex, count);
      result.game.pendingPunishment = 0;
      result.game.phase = "normal";
      result.game.currentPlayerIndex =
        ((result.game.currentPlayerIndex + result.game.direction) % result.game.players.length +
          result.game.players.length) % result.game.players.length;
      setGame(result.game);
      setMessage(`Drew ${count} card${count === 1 ? "" : "s"}.`);
    } catch (error) {
      setMessage(error.message);
    }
  }

  function declareNiko() {
    if (!game) return;
    if (mode === "online") {
      socketRef.current?.emit("declare-niko", { code: roomCode });
      return;
    }
    try {
      setGame(declareNikoKadi(game, game.currentPlayerIndex));
    } catch (error) {
      setMessage(error.message);
    }
  }

  function sendChat(event) {
    event.preventEvent?.();
    event.preventDefault();
    const text = chatText.trim();
    if (!text) return;
    if (mode === "online") {
      socketRef.current?.emit("chat-message", { code: roomCode, text });
    } else {
      setChat((old) => [...old, { id: Date.now(), name: humanName, text }]);
    }
    setChatText("");
  }

  const canDeclare = useMemo(() =>
    !!game && game.status === "playing" &&
    currentPlayer?.isHuman &&
    currentPlayer.hand.length === 1,
  [game, currentPlayer]);

  if (!game) {
    return (
      <main className="setup-page">
        <section className="setup-card">
          <div className="brand-logo">NK</div>
          <h1>NIKO KADI</h1>
          <p className="tagline">Play your cards. Claim your win.</p>
          <div className="mode-selector">
            {[
              ["solo", "🤖", "Solo"],
              ["local", "👥", "Local"],
              ["online", "🌐", "Friends"]
            ].map(([value, icon, label]) => (
              <button key={value} className={`mode-option ${mode === value ? "selected" : ""}`} onClick={() => setMode(value)}>
                <span>{icon}</span><strong>{label}</strong>
              </button>
            ))}
          </div>

          <label>Player name
            <input value={humanName} maxLength={20} onChange={(event) => setHumanName(event.target.value)} />
          </label>

          {mode === "local" && (
            <div className="player-name-list">
              {Array.from({ length: playerCount }, (_, index) => (
                <label key={index}>Player {index + 1}
                  <input value={names[index]} maxLength={20} onChange={(event) => updateName(index, event.target.value)} />
                </label>
              ))}
            </div>
          )}

          <label>Total players
            <select value={playerCount} onChange={(event) => setPlayerCount(Number(event.target.value))}>
              {(mode === "solo" ? [2, 3, 4] : [2, 3, 4, 5, 6, 7, 8]).map((count) =>
                <option key={count} value={count}>{count} players</option>)}
            </select>
          </label>
          <label>Decks
            <select value={deckCount} onChange={(event) => setDeckCount(Number(event.target.value))}>
              {[1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count} ({count * 54} cards)</option>)}
            </select>
          </label>
          <label>Cards per player
            <select value={handSize} onChange={(event) => setHandSize(Number(event.target.value))}>
              {[1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>

          {mode === "online" ? (
            <div className="online-actions">
              <button className="primary-btn" type="button" onClick={createOnlineRoom}>CREATE ROOM</button>
              <div className="join-row">
                <input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="ROOM CODE" />
                <button className="secondary-btn" type="button" onClick={joinOnlineRoom}>JOIN</button>
              </div>
              {roomCode && <button className="primary-btn" type="button" onClick={startOnlineGame}>START ROOM {roomCode}</button>}
            </div>
          ) : (
            <button className="primary-btn" type="button" onClick={startLocalGame}>START GAME</button>
          )}
          {message && <p className="message">{message}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="game-page">
      <header className="game-header">
        <div className="header-brand"><span className="small-logo">NK</span><div><h1>NIKO KADI</h1><small>{mode === "solo" ? "Solo" : mode === "local" ? "Local" : `Room ${roomCode}`}</small></div></div>
        <button className="secondary-btn" onClick={() => { setGame(null); setChat([]); setSelected([]); }}>New Game</button>
      </header>

      <section className="game-info">
        <div><span>Turn</span><strong>{currentPlayer?.name}</strong></div>
        <div><span>Direction</span><strong>{game.direction === -1 ? "Reverse" : "Forward"}</strong></div>
        <div><span>Punishment</span><strong>{game.pendingPunishment || 0}</strong></div>
        <div><span>Draw pile</span><strong>{game.drawPile.length}</strong></div>
      </section>

      <section className="table-area">
        <div className="players-area">
          {game.players.map((player, index) => (
            <div key={player.id} className={`player-box ${index === game.currentPlayerIndex ? "active-player" : ""}`}>
              <div className="avatar">{player.name[0].toUpperCase()}</div>
              <strong>{player.name}</strong>
              <span>{player.hand.length} cards</span>
              {game.nikoDeclaration?.playerId === player.id && <small className="niko-badge">NIKO KADI</small>}
            </div>
          ))}
        </div>

        <div className="centre-table">
          <div className="draw-area"><div className="pile-label">DRAW PILE</div><div className="card-back card-stack"><div className="card-back-inner">NK</div></div></div>
          <div className="discard-area"><div className="pile-label">REFERENCE</div><PlayingCard card={topCard} disabled /><small>{game.activeSuit ? `${game.activeSuit} / ${game.activeRank || "ACE"}` : "Normal"}</small></div>
        </div>
      </section>

      <section className="message-area"><h3>{currentPlayer?.name}'s turn</h3><p>{message || game.message}</p></section>

      <section className="hand-area">
        <div className="hand-heading"><h2>{currentPlayer?.isHuman ? `${currentPlayer.name}'s Cards` : "Computer's turn"}</h2><span>{currentPlayer?.hand.length || 0} cards</span></div>
        <div className="player-hand">
          {currentPlayer?.isHuman
            ? currentPlayer.hand.map((card) => (
                <PlayingCard key={card.id} card={card} selected={selected.includes(card.id)} onClick={() => toggleCard(card.id)} disabled={game.status === "finished"} />
              ))
            : <p className="computer-wait"><span>🤖</span> Computer is thinking...</p>}
        </div>
        {currentPlayer?.isHuman && (
          <div className="game-actions">
            {selected.length > 0 && <button className="secondary-btn" onClick={playSelected}>PLAY SELECTED ({selected.length})</button>}
            {canDeclare && <button className="declaration-btn" onClick={declareNiko}>DECLARED NIKO KADI</button>}
            <button className="primary-btn" onClick={draw}>{game.phase === "punishment" ? `DRAW ${game.pendingPunishment}` : "DRAW A CARD"}</button>
          </div>
        )}
      </section>

      {chatOpen && (
        <aside className="chat-panel">
          <div className="chat-heading"><strong>Room chat</strong><button type="button" onClick={() => setChatOpen(false)}>×</button></div>
          <div className="chat-messages">
            {chat.map((item) => <div key={item.id}><strong>{item.name}</strong><span>{item.text}</span></div>)}
          </div>
          <form onSubmit={sendChat}><input value={chatText} maxLength={300} onChange={(event) => setChatText(event.target.value)} placeholder="Message..." /><button type="submit">Send</button></form>
        </aside>
      )}
      {!chatOpen && <button className="chat-toggle" onClick={() => setChatOpen(true)}>Chat</button>}
    </main>
  );
}
