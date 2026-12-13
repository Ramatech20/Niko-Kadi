import { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  ACE_REQUEST_RANKS,
  SUITS,
  canPlayCard,
  chooseAceRequest,
  cloneGame,
  createGame,
  declareNikoKadi,
  drawForCurrent,
  getCardLabel,
  isChoosingAceRequest,
  playCards
} from "./game/gameEngine";
import { takeBotTurn } from "./game/bot";
import "./App.css";

const SUIT_SYMBOLS = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
const BOT_DELAY_MS = 900;

function isRedSuit(suit) {
  return suit === "hearts" || suit === "diamonds";
}

function PlayingCard({ card, selected, dimmed, onClick, disabled }) {
  if (!card) return null;
  if (card.hidden) return <div className="card-back"><div className="card-back-inner">NK</div></div>;
  const red = isRedSuit(card.suit) || card.color === "red";
  return (
    <button
      type="button"
      className={`playing-card ${red ? "red-card" : "black-card"} ${selected ? "selected-card" : ""} ${dimmed ? "dimmed-card" : ""}`}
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
        </>
      )}
    </button>
  );
}

function describeTable(game) {
  if (game.phase === "punishment") return `Punishment: ${game.pendingPunishment} cards`;
  if (game.phase === "question") return `Answer with ${SUIT_SYMBOLS[game.pendingQuestionSuit]}`;
  const request = game.pendingAceRequest;
  if (game.phase === "ace-request" && request?.rank) {
    return `Requested ${request.rank}${SUIT_SYMBOLS[request.suit]}`;
  }
  if (game.phase === "ace-request") return "Choosing a request…";
  const suit = game.activeSuit ? SUIT_SYMBOLS[game.activeSuit] : "";
  return game.activeRank ? `Match ${suit} or ${game.activeRank}` : `Match ${suit}`;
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
  const [notice, setNotice] = useState("");
  const [chatOpen, setChatOpen] = useState(() => window.innerWidth >= 900);
  const [chat, setChat] = useState([]);
  const [chatText, setChatText] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [lobby, setLobby] = useState({ players: [], hostId: null });
  const [myId, setMyId] = useState(null);
  const [reqRank, setReqRank] = useState(null);
  const [reqSuit, setReqSuit] = useState(null);
  const socketRef = useRef(null);
  const chatEndRef = useRef(null);

  /* ---------- derived state ---------- */
  const currentPlayer = game?.players?.[game.currentPlayerIndex];
  const topCard = game?.discardPile?.at(-1);
  // "me" = whose hand is shown at the bottom of the screen.
  const me = !game ? null
    : mode === "online" ? game.players.find((p) => p.id === game.myPlayerId)
    : mode === "solo" ? game.players[0]
    : currentPlayer;
  const isMyTurn = !!game && game.status === "playing" && !!me && currentPlayer?.id === me.id;
  const choosingAce = isMyTurn && isChoosingAceRequest(game, me.id);
  const isHost = !!myId && lobby.hostId === myId;
  const winner = game?.status === "finished"
    ? game.players.find((p) => p.id === game.winner)
    : null;

  const selectedCards = useMemo(
    () => (me ? selected.map((id) => me.hand.find((c) => c.id === id)).filter(Boolean) : []),
    [selected, me]
  );
  const playableRanks = useMemo(() => {
    if (!game || !me || !isMyTurn || me.hand.some((c) => c.hidden)) return null;
    return new Set(me.hand.filter((c) => canPlayCard(c, game)).map((c) => c.rank));
  }, [game, me, isMyTurn]);
  const canDeclare = isMyTurn && !choosingAce && me.hand.length === 1 &&
    game.nikoDeclaration?.playerId !== me.id;

  /* ---------- online connection ---------- */
  useEffect(() => {
    if (mode !== "online") return;
    const client = io(import.meta.env.VITE_SERVER_URL || "http://localhost:3001");
    client.on("connect", () => setMyId(client.id));
    client.on("game-state", (state) => { setGame(state); setNotice(""); });
    client.on("room-chat", setChat);
    client.on("room-update", setLobby);
    client.on("game-error", setNotice);
    socketRef.current = client;
    return () => { client.disconnect(); socketRef.current = null; };
  }, [mode]);

  /* ---------- computer players (solo only; online bots live on the server) ---------- */
  useEffect(() => {
    if (mode !== "solo" || !game || game.status !== "playing") return;
    if (currentPlayer?.isHuman) return;
    const timer = setTimeout(() => setGame((g) => takeBotTurn(g)), BOT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [game, mode, currentPlayer]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: "end" });
  }, [chat, chatOpen]);

  /* ---------- actions ---------- */
  // Every local action works on a COPY so React always sees a new object.
  function run(action) {
    try {
      setGame(action(cloneGame(game)));
      setNotice("");
      setSelected([]);
    } catch (error) {
      setNotice(error.message);
    }
  }

  function updateName(index, value) {
    setNames((old) => old.map((name, i) => (i === index ? value : name)));
  }

  function changeMode(value) {
    setMode(value);
    setRoomCode("");
    setLobby({ players: [], hostId: null });
    setNotice("");
    if (value === "solo" && playerCount > 4) setPlayerCount(4);
  }

  function startLocalGame() {
    try {
      const localNames = mode === "solo"
        ? [humanName, ...Array.from({ length: playerCount - 1 }, (_, i) => `Computer ${i + 1}`)]
        : names.slice(0, playerCount);
      const next = createGame({ playerCount, deckCount, handSize, names: localNames });
      next.players = next.players.map((player, index) => ({
        ...player,
        isHuman: mode === "local" ? true : index === 0
      }));
      setGame(next);
      setSelected([]);
      setNotice("");
    } catch (error) {
      setNotice(error.message);
    }
  }

  function createOnlineRoom() {
    socketRef.current?.emit(
      "create-room",
      { name: humanName, playerCount, deckCount, handSize },
      (reply) => (reply.ok ? setRoomCode(reply.code) : setNotice(reply.message))
    );
  }

  function joinOnlineRoom() {
    socketRef.current?.emit("join-room", { code: joinCode, name: humanName }, (reply) =>
      reply.ok ? setRoomCode(reply.code) : setNotice(reply.message));
  }

  function startOnlineGame() {
    socketRef.current?.emit("start-room", { code: roomCode }, (reply) => {
      if (!reply?.ok) setNotice(reply?.message || "Could not start.");
    });
  }

  function backToMenu() {
    setGame(null);
    setSelected([]);
    setChat([]);
    setNotice("");
    setRoomCode("");
    setLobby({ players: [], hostId: null });
    if (mode === "online" && socketRef.current) {
      // Reconnect so the server frees our seat / room.
      socketRef.current.disconnect();
      socketRef.current.connect();
    }
  }

  function toggleCard(cardId) {
    setSelected((old) => (old.includes(cardId) ? old.filter((id) => id !== cardId) : [...old, cardId]));
  }

  function playSelected() {
    if (!isMyTurn || selectedCards.length === 0) return;
    if (mode === "online") {
      socketRef.current?.emit("play-cards", { code: roomCode, cardIds: selectedCards.map((c) => c.id) });
      setSelected([]);
      return;
    }
    run((g) => playCards(g, g.currentPlayerIndex, selectedCards));
  }

  function draw() {
    if (!isMyTurn) return;
    if (mode === "online") socketRef.current?.emit("draw-card", { code: roomCode });
    else run((g) => drawForCurrent(g).game);
  }

  function declareNiko() {
    if (!canDeclare) return;
    if (mode === "online") socketRef.current?.emit("declare-niko", { code: roomCode });
    else run((g) => declareNikoKadi(g, g.currentPlayerIndex));
  }

  function confirmAceRequest() {
    if (!choosingAce || !reqRank || !reqSuit) return;
    if (mode === "online") {
      socketRef.current?.emit("choose-ace", { code: roomCode, rank: reqRank, suit: reqSuit });
    } else {
      run((g) => chooseAceRequest(g, g.currentPlayerIndex, { rank: reqRank, suit: reqSuit }));
    }
    setReqRank(null);
    setReqSuit(null);
  }

  function sendChat(event) {
    event.preventDefault();
    const text = chatText.trim();
    if (!text || mode !== "online") return;
    socketRef.current?.emit("chat-message", { code: roomCode, text });
    setChatText("");
  }

  /* ---------- setup screen ---------- */
  if (!game) {
    return (
      <main className="setup-page">
        <section className="setup-card">
          <div className="setup-head">
            <div className="brand-logo">NK</div>
            <div>
              <h1>NIKO KADI</h1>
              <p className="tagline">Play your cards. Claim your win.</p>
            </div>
          </div>

          <div className="mode-selector">
            {[["solo", "🤖", "Solo"], ["local", "👥", "Local"], ["online", "🌐", "Friends"]].map(([value, icon, label]) => (
              <button key={value} type="button" className={`mode-option ${mode === value ? "selected" : ""}`} onClick={() => changeMode(value)}>
                <span>{icon}</span><strong>{label}</strong>
              </button>
            ))}
          </div>

          <label>Player name
            <input value={humanName} maxLength={20} onChange={(e) => setHumanName(e.target.value)} />
          </label>

          {mode === "local" && (
            <div className="player-name-list">
              {Array.from({ length: playerCount }, (_, index) => (
                <label key={index}>Player {index + 1}
                  <input value={names[index] ?? ""} maxLength={20} onChange={(e) => updateName(index, e.target.value)} />
                </label>
              ))}
            </div>
          )}

          <div className="setup-row">
            <label>Players
              <select value={playerCount} onChange={(e) => setPlayerCount(Number(e.target.value))}>
                {(mode === "solo" ? [2, 3, 4] : [2, 3, 4, 5, 6, 7, 8]).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>Decks
              <select value={deckCount} onChange={(e) => setDeckCount(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>Cards each
              <select value={handSize} onChange={(e) => setHandSize(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>

          {mode === "online" ? (
            roomCode ? (
              <div className="online-actions">
                <div className="lobby-box">
                  <span>Room code</span><strong>{roomCode}</strong>
                  <small>{lobby.players.join(", ") || "Waiting…"}</small>
                </div>
                {isHost
                  ? <button className="primary-btn" type="button" onClick={startOnlineGame}>START GAME</button>
                  : <p className="message">Waiting for the host to start…</p>}
              </div>
            ) : (
              <div className="online-actions">
                <button className="primary-btn" type="button" onClick={createOnlineRoom}>CREATE ROOM</button>
                <div className="join-row">
                  <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="ROOM CODE" />
                  <button className="secondary-btn" type="button" onClick={joinOnlineRoom}>JOIN</button>
                </div>
              </div>
            )
          ) : (
            <button className="primary-btn" type="button" onClick={startLocalGame}>START GAME</button>
          )}
          {notice && <p className="message">{notice}</p>}
        </section>
      </main>
    );
  }

  /* ---------- game screen ---------- */
  const opponents = game.players.filter((p) => p.id !== me?.id);
  const myHand = me?.hand ?? [];
  const drawCount = game.drawPileCount ?? game.drawPile.length;
  const statusLine = notice || game.message;
  const handColumns = myHand.length > 1
    ? `repeat(${myHand.length - 1}, minmax(var(--card-min), var(--card-w))) var(--card-w)`
    : "var(--card-w)";

  return (
    <main className={`game-page ${mode === "online" && chatOpen ? "with-chat" : ""}`}>
      <header className="topbar">
        <div className="header-brand">
          <span className="small-logo">NK</span>
          <div>
            <h1>NIKO KADI</h1>
            <small>{mode === "solo" ? "Solo" : mode === "local" ? "Local" : `Room ${roomCode}`}</small>
          </div>
        </div>
        <div className="chips">
          <div className="chip"><span>Turn</span><strong>{currentPlayer?.name}</strong></div>
          <div className="chip"><span>Direction</span><strong>{game.direction === -1 ? "↺" : "↻"}</strong></div>
          <div className="chip"><span>Punish</span><strong>{game.pendingPunishment || 0}</strong></div>
          <div className="chip"><span>Deck</span><strong>{drawCount}</strong></div>
        </div>
        <div className="top-actions">
          {mode === "online" && (
            <button type="button" className="secondary-btn" onClick={() => setChatOpen((o) => !o)}>
              💬<span className="hide-sm"> Chat</span>
            </button>
          )}
          <button type="button" className="secondary-btn" onClick={backToMenu}>New<span className="hide-sm"> Game</span></button>
        </div>
      </header>

      <div className="game-body">
        <section className="play-column">
          <div className="table-area">
            <div className="players-area">
              {opponents.map((player) => {
                const active = player.id === currentPlayer?.id;
                return (
                  <div key={player.id} className={`player-box ${active ? "active-player" : ""}`}>
                    <div className="avatar">{player.name[0]?.toUpperCase()}</div>
                    <div className="player-meta">
                      <strong>{player.name}</strong>
                      <span>{player.hand.length} card{player.hand.length === 1 ? "" : "s"}</span>
                    </div>
                    {game.nikoDeclaration?.playerId === player.id && <small className="niko-badge">NIKO KADI</small>}
                  </div>
                );
              })}
            </div>

            <div className="centre-table">
              <div className="pile">
                <div className="pile-label">DRAW</div>
                <div className="card-back card-stack"><div className="card-back-inner">NK</div></div>
                <small>{drawCount}</small>
              </div>
              <div className="pile">
                <div className="pile-label">TABLE</div>
                <PlayingCard card={topCard} disabled />
                <small className="table-status">{describeTable(game)}</small>
              </div>
            </div>

            <div className="message-area" aria-live="polite">
              <p>
                {isMyTurn
                  ? <strong>Your turn. </strong>
                  : game.status === "playing" && <strong>{currentPlayer?.name}{currentPlayer?.isHuman ? "'s turn. " : " is thinking… "}</strong>}
                {statusLine}
              </p>
            </div>
          </div>

          <div className="hand-dock">
            <div className="hand-heading">
              <div className="hand-title">
                <h2>{me?.name}</h2>
                <span>{myHand.length} card{myHand.length === 1 ? "" : "s"}</span>
                {game.nikoDeclaration?.playerId === me?.id && <small className="niko-badge">NIKO KADI</small>}
              </div>
              <div className="game-actions">
                {selectedCards.length > 0 && isMyTurn && !choosingAce && (
                  <button type="button" className="secondary-btn play-btn" onClick={playSelected}>PLAY ({selectedCards.length})</button>
                )}
                {canDeclare && <button type="button" className="declaration-btn" onClick={declareNiko}>NIKO KADI!</button>}
                <button type="button" className="primary-btn" onClick={draw} disabled={!isMyTurn || choosingAce}>
                  {game.phase === "punishment" ? `DRAW ${game.pendingPunishment}` : "DRAW"}
                </button>
              </div>
            </div>
            <div className="player-hand" style={{ gridTemplateColumns: handColumns }}>
              {myHand.map((card) => (
                <PlayingCard
                  key={card.id}
                  card={card}
                  selected={selected.includes(card.id)}
                  dimmed={!!playableRanks && !playableRanks.has(card.rank)}
                  onClick={() => toggleCard(card.id)}
                  disabled={!isMyTurn || choosingAce}
                />
              ))}
            </div>
          </div>
        </section>

        {mode === "online" && chatOpen && (
          <aside className="chat-panel">
            <div className="chat-heading">
              <strong>Room chat</strong>
              <button type="button" onClick={() => setChatOpen(false)} aria-label="Close chat">×</button>
            </div>
            <div className="chat-messages">
              {chat.length === 0 && <p className="chat-empty">No messages yet.</p>}
              {chat.map((item) => <div key={item.id}><strong>{item.name}</strong><span>{item.text}</span></div>)}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={sendChat}>
              <input value={chatText} maxLength={300} onChange={(e) => setChatText(e.target.value)} placeholder="Message…" />
              <button type="submit">Send</button>
            </form>
          </aside>
        )}
      </div>

      {choosingAce && (
        <div className="request-modal">
          <div className="request-card">
            <h3>A♠ — request a card</h3>
            <div className="request-suits">
              {SUITS.map((suit) => (
                <button key={suit} type="button" className={`${isRedSuit(suit) ? "red" : ""} ${reqSuit === suit ? "picked" : ""}`} onClick={() => setReqSuit(suit)}>
                  {SUIT_SYMBOLS[suit]}
                </button>
              ))}
            </div>
            <div className="request-ranks">
              {ACE_REQUEST_RANKS.map((rank) => (
                <button key={rank} type="button" className={reqRank === rank ? "picked" : ""} onClick={() => setReqRank(rank)}>{rank}</button>
              ))}
            </div>
            <button type="button" className="primary-btn" disabled={!reqRank || !reqSuit} onClick={confirmAceRequest}>
              {reqRank && reqSuit ? `REQUEST ${reqRank}${SUIT_SYMBOLS[reqSuit]}` : "PICK A RANK AND SUIT"}
            </button>
          </div>
        </div>
      )}

      {winner && (
        <div className="request-modal">
          <div className="request-card">
            <h3>🏆 {winner.name} wins!</h3>
            <p className="winner-sub">{winner.id === me?.id && mode !== "local" ? "Congratulations!" : "Better luck next round."}</p>
            <button type="button" className="primary-btn" onClick={backToMenu}>BACK TO MENU</button>
          </div>
        </div>
      )}
    </main>
  );
}