import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import { useAppStore } from '../app/store';
import { useLobbyStore } from '../features/lobby/lobby-store';
import {
  RoomsApiError,
  roomsApi,
  type CardState,
  type CardType,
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

  return (
    <section className="page-section">
      <h1>Игра</h1>
      {storeError && <p className="error-text">{storeError}</p>}
      <div className="room-meta">
        <span>Комната: {roomState.room.code}</span>
        <span>Ход: {teamLabel(game.currentTeam)}</span>
        <span>Роль: {roleLabel(roomState.me)}</span>
      </div>

      <div className="score-row">
        <span>Красные: {game.score.redRevealed}/{game.score.redTotal}</span>
        <span>Синие: {game.score.blueRevealed}/{game.score.blueTotal}</span>
      </div>

      <div className="game-layout">
        <div className="game-board" aria-label="Поле 5 на 5">
          {game.cards.map((card) => (
            <GameCard card={card} key={card.id} />
          ))}
        </div>

        <aside className="game-sidebar">
          <TeamRoster players={redPlayers} team="RED" />
          <TeamRoster players={bluePlayers} team="BLUE" />
        </aside>
      </div>
    </section>
  );
}

function GameCard({ card }: { card: CardState }): JSX.Element {
  const typeClass = card.cardType ? `card-${card.cardType.toLowerCase()}` : 'card-hidden';

  return (
    <div className={`game-card ${typeClass}`}>
      <span>{card.word}</span>
      {card.cardType && <small>{cardTypeLabel(card.cardType)}</small>}
    </div>
  );
}

function TeamRoster({ players, team }: { players: PlayerSummary[]; team: Team }): JSX.Element {
  return (
    <section className={`team-panel team-${team.toLowerCase()}`}>
      <h2>{teamLabel(team)}</h2>
      <div className="players-list">
        {players.map((player) => (
          <div className="player-row" key={player.id}>
            <span className={`color-swatch color-${player.color}`} />
            <span>{player.displayName}</span>
            <span className="badge">{roleLabel(player)}</span>
          </div>
        ))}
      </div>
    </section>
  );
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
