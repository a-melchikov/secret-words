import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import { useAppStore } from '../app/store';
import { useLobbyStore } from '../features/lobby/lobby-store';
import {
  RoomsApiError,
  roomsApi,
  type CardState,
  type CardType,
  type GameResultReason,
  type PlayerSummary,
  type RoomStateResponse,
  type Team
} from '../shared/api/rooms';
import { createSocketClient } from '../shared/socket/socket-client';

interface SocketErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

type SocketAck<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: SocketErrorPayload };

export function GamePage(): JSX.Element {
  const { roomCode } = useParams();
  const socketRef = useRef<Socket | null>(null);
  const storedRoomCode = useAppStore((state) => state.roomCode);
  const playerId = useAppStore((state) => state.playerId);
  const sessionToken = useAppStore((state) => state.sessionToken);
  const roomState = useLobbyStore((state) => state.roomState);
  const setRoomState = useLobbyStore((state) => state.setRoomState);
  const setError = useLobbyStore((state) => state.setError);
  const storeError = useLobbyStore((state) => state.error);
  const [isLoading, setIsLoading] = useState(false);
  const [hintWord, setHintWord] = useState('');
  const [hintCount, setHintCount] = useState(1);
  const [pendingReveal, setPendingReveal] = useState<CardState | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const session = useMemo(() => {
    if (!storedRoomCode || !playerId || !sessionToken) {
      return null;
    }

    return { roomCode: storedRoomCode, playerId, sessionToken };
  }, [playerId, sessionToken, storedRoomCode]);
  const normalizedRoomCode = roomCode?.toUpperCase();
  const isOwnSession = Boolean(session && session.roomCode === normalizedRoomCode);

  useEffect(() => {
    if (!session || !isOwnSession) {
      return;
    }

    let isActive = true;
    const socket = createSocketClient(session);
    socketRef.current = socket;
    setIsLoading(true);
    setError(null);

    socket.on('connect', () => {
      socket.emit('room:join-socket', { roomCode: session.roomCode });
    });
    socket.on('room:state', (nextRoomState: RoomStateResponse) => {
      setRoomState(nextRoomState);
      setError(null);
    });
    socket.on('connect_error', (connectError: Error & { data?: SocketErrorPayload }) => {
      setError(connectError.data?.message ?? connectError.message);
    });
    socket.on('error', (socketError: SocketErrorPayload) => {
      setError(socketError.message);
    });
    socket.on('game:error', (socketError: SocketErrorPayload) => {
      setError(socketError.message);
    });
    socket.on('game:card-revealed', (payload: { word: string; revealedType: CardType }) => {
      setActionMessage(`Открыто: ${payload.word} — ${cardTypeLabel(payload.revealedType)}`);
    });
    socket.on('game:finished', (payload: { winnerTeam: Team; reason: GameResultReason }) => {
      setActionMessage(`Игра завершена: ${teamLabel(payload.winnerTeam)} победила, ${finishReasonLabel(payload.reason)}`);
    });

    roomsApi
      .reconnect(session)
      .then((response) => {
        if (!isActive) {
          return;
        }

        setRoomState(response.roomState);
        socket.connect();
      })
      .catch((caughtError) => {
        setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить игру');
      })
      .finally(() => setIsLoading(false));

    return () => {
      isActive = false;
      socket.removeAllListeners();
      socket.disconnect();

      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [isOwnSession, session, setError, setRoomState]);

  if (!session || !isOwnSession) {
    return (
      <section className="page-section">
        <h1>Игра</h1>
        <p>Для этой комнаты нет сохранённой сессии игрока.</p>
        <Link className="button primary" to={`/rooms/${roomCode ?? ''}/join`}>
          Войти в комнату
        </Link>
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="page-section">
        <h1>Игра</h1>
        <p>Загружаем состояние партии...</p>
      </section>
    );
  }

  if (!roomState?.game) {
    return (
      <section className="page-section">
        <h1>Игра</h1>
        {storeError && <p className="error-text">{storeError}</p>}
        <p>Партия ещё не запущена.</p>
        <Link className="button" to={`/rooms/${normalizedRoomCode ?? ''}/lobby`}>
          Вернуться в лобби
        </Link>
      </section>
    );
  }

  const { game } = roomState;
  const redPlayers = roomState.players.filter((player) => player.team === 'RED');
  const bluePlayers = roomState.players.filter((player) => player.team === 'BLUE');
  const currentTurn = game.currentTurn;
  const isCurrentSpymaster =
    roomState.me.role === 'SPYMASTER' &&
    roomState.me.team === game.currentTeam &&
    currentTurn?.spymasterPlayerId === roomState.me.id;
  const isSelectedGuesser = currentTurn?.guesserPlayerId === roomState.me.id;
  const remainingGuesses =
    currentTurn?.hintCount === null || currentTurn?.hintCount === undefined
      ? null
      : Math.max(0, currentTurn.hintCount + 1 - currentTurn.guessesMade);

  function emitGameAction<T>(
    eventName: string,
    payload: Record<string, unknown>,
    onSuccess?: (data: T | undefined) => void
  ): void {
    if (!socketRef.current?.connected) {
      setError('Нет подключения к игре');
      return;
    }

    socketRef.current.emit(eventName, payload, (ack: SocketAck<T>) => {
      if (!ack.ok) {
        setError(ack.error.message);
        return;
      }

      setError(null);
      onSuccess?.(ack.data);
    });
  }

  function handleSelectGuesser(selectedPlayerId: string): void {
    emitGameAction<RoomStateResponse>('game:select-guesser', { playerId: selectedPlayerId });
  }

  function handleGiveHint(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    emitGameAction<RoomStateResponse>('game:give-hint', {
      word: hintWord,
      count: hintCount
    });
  }

  function handleRequestReveal(card: CardState): void {
    emitGameAction<{ cardId: string; word: string }>('game:request-card-reveal', { cardId: card.id }, () => {
      setPendingReveal(card);
    });
  }

  function handleConfirmReveal(): void {
    if (!pendingReveal) {
      return;
    }

    emitGameAction<RoomStateResponse>('game:confirm-card-reveal', { cardId: pendingReveal.id }, () => {
      setPendingReveal(null);
    });
  }

  function handleEndTurn(): void {
    emitGameAction<RoomStateResponse>('game:end-turn', {});
  }

  return (
    <section className="page-section">
      <h1>Игра</h1>
      {storeError && <p className="error-text">{storeError}</p>}
      {actionMessage && <p className="status-message">{actionMessage}</p>}
      <div className="room-meta">
        <span>Комната: {roomState.room.code}</span>
        <span>Ход: {teamLabel(game.currentTeam)}</span>
        <span>Роль: {roleLabel(roomState.me)}</span>
      </div>

      {game.status === 'FINISHED' && (
        <section className="finished-panel">
          <h2>{game.winnerTeam ? `${teamLabel(game.winnerTeam)} победила` : 'Игра завершена'}</h2>
          {game.resultReason && <p>{finishReasonLabel(game.resultReason)}</p>}
        </section>
      )}

      <div className="score-row">
        <span>Красные: {game.score.redRevealed}/{game.score.redTotal}</span>
        <span>Синие: {game.score.blueRevealed}/{game.score.blueTotal}</span>
      </div>

      <section className="turn-panel">
        <h2>{phaseLabel(currentTurn?.phase ?? 'ENDED')}</h2>
        {currentTurn?.hintWord && currentTurn.hintCount !== null && (
          <p>
            Подсказка: <strong>{currentTurn.hintWord}</strong> {currentTurn.hintCount}. Осталось открытий:{' '}
            {remainingGuesses ?? 0}
          </p>
        )}
        {isCurrentSpymaster && currentTurn?.phase === 'WAITING_FOR_HINT' && (
          <form className="hint-form" onSubmit={handleGiveHint}>
            <input
              minLength={1}
              maxLength={64}
              required
              value={hintWord}
              onChange={(event) => setHintWord(event.target.value)}
              placeholder="Подсказка"
            />
            <input
              min={1}
              max={25}
              required
              type="number"
              value={hintCount}
              onChange={(event) => setHintCount(Number(event.target.value))}
            />
            <button className="button primary" type="submit">
              Дать подсказку
            </button>
          </form>
        )}
        {(isSelectedGuesser || isCurrentSpymaster) && currentTurn?.phase === 'GUESSING' && (
          <button className="button" type="button" onClick={handleEndTurn}>
            Завершить ход
          </button>
        )}
      </section>

      <div className="game-layout">
        <div className="game-board" aria-label="Поле 5 на 5">
          {game.cards.map((card) => (
            <GameCard
              canRequestReveal={
                game.status === 'IN_PROGRESS' &&
                isSelectedGuesser &&
                currentTurn?.phase === 'GUESSING' &&
                !card.revealed &&
                (remainingGuesses ?? 0) > 0
              }
              card={card}
              key={card.id}
              onRequestReveal={handleRequestReveal}
            />
          ))}
        </div>

        <aside className="game-sidebar">
          <TeamRoster
            canSelectGuesser={isCurrentSpymaster && currentTurn?.phase === 'WAITING_FOR_GUESSER'}
            currentPlayerId={roomState.me.id}
            onSelectGuesser={handleSelectGuesser}
            players={redPlayers}
            team="RED"
          />
          <TeamRoster
            canSelectGuesser={isCurrentSpymaster && currentTurn?.phase === 'WAITING_FOR_GUESSER'}
            currentPlayerId={roomState.me.id}
            onSelectGuesser={handleSelectGuesser}
            players={bluePlayers}
            team="BLUE"
          />
        </aside>
      </div>

      {pendingReveal && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true">
            <h2>Открыть слово «{pendingReveal.word}»?</h2>
            <div className="actions">
              <button className="button primary" type="button" onClick={handleConfirmReveal}>
                Открыть
              </button>
              <button className="button" type="button" onClick={() => setPendingReveal(null)}>
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function GameCard({
  canRequestReveal,
  card,
  onRequestReveal
}: {
  canRequestReveal: boolean;
  card: CardState;
  onRequestReveal: (card: CardState) => void;
}): JSX.Element {
  const typeClass = card.cardType ? `card-${card.cardType.toLowerCase()}` : 'card-hidden';

  return (
    <button
      className={`game-card ${typeClass}`}
      disabled={!canRequestReveal}
      type="button"
      onClick={() => onRequestReveal(card)}
    >
      <span>{card.word}</span>
      {card.cardType && <small>{cardTypeLabel(card.cardType)}</small>}
    </button>
  );
}

function TeamRoster({
  canSelectGuesser,
  currentPlayerId,
  onSelectGuesser,
  players,
  team
}: {
  canSelectGuesser: boolean;
  currentPlayerId: string;
  onSelectGuesser: (playerId: string) => void;
  players: PlayerSummary[];
  team: Team;
}): JSX.Element {
  return (
    <section className={`team-panel team-${team.toLowerCase()}`}>
      <h2>{teamLabel(team)}</h2>
      <div className="players-list">
        {players.map((player) => (
          <div className="player-row" key={player.id}>
            <span className={`color-swatch color-${player.color}`} />
            <span>{player.displayName}</span>
            <span className="badge">{roleLabel(player)}</span>
            {canSelectGuesser && player.role === 'PLAYER' && player.id !== currentPlayerId && (
              <button className="button compact" type="button" onClick={() => onSelectGuesser(player.id)}>
                Угадывает
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function phaseLabel(phase: string): string {
  const labels: Record<string, string> = {
    WAITING_FOR_GUESSER: 'Капитан выбирает угадывающего',
    WAITING_FOR_HINT: 'Капитан даёт подсказку',
    GUESSING: 'Угадывающий открывает карточки',
    ENDED: 'Ход завершён'
  };

  return labels[phase] ?? 'Ход';
}

function teamLabel(team: Team): string {
  return team === 'RED' ? 'Красная команда' : 'Синяя команда';
}

function roleLabel(player: PlayerSummary): string {
  if (player.role === 'SPYMASTER') {
    return player.isHost ? 'host, капитан' : 'капитан';
  }

  if (player.role === 'SPECTATOR') {
    return player.isHost ? 'host, зритель' : 'зритель';
  }

  return player.isHost ? 'host, игрок' : 'игрок';
}

function cardTypeLabel(cardType: CardType): string {
  const labels: Record<CardType, string> = {
    RED: 'красная',
    BLUE: 'синяя',
    NEUTRAL: 'нейтральная',
    ASSASSIN: 'убийца'
  };

  return labels[cardType];
}

function finishReasonLabel(reason: GameResultReason): string {
  const labels: Record<GameResultReason, string> = {
    ALL_TEAM_CARDS_REVEALED: 'Открыты все карточки команды',
    ASSASSIN_REVEALED: 'Открыта карточка убийцы',
    MANUAL_END: 'Игра завершена вручную',
    ABANDONED: 'Игра прервана'
  };

  return labels[reason];
}
