import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import { useAppStore } from '../app/store';
import { useLobbyStore } from '../features/lobby/lobby-store';
import {
  RoomsApiError,
  roomsApi,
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

interface HostChangedPayload {
  oldHostPlayerId: string;
  newHostPlayerId: string;
}

type SocketAck<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: SocketErrorPayload };

interface CopyToast {
  id: number;
  message: string;
  variant: 'success' | 'error';
}

const teamLabels: Record<Team, string> = {
  RED: 'Красная команда',
  BLUE: 'Синяя команда'
};

const socketStatusLabels = {
  idle: 'Не подключено',
  connecting: 'Подключаемся...',
  connected: 'В сети',
  reconnecting: 'Восстанавливаем соединение...',
  disconnected: 'Соединение потеряно',
  'auth-error': 'Ошибка сессии'
} as const;

export function LobbyPage(): JSX.Element {
  const { roomCode } = useParams();
  const navigate = useNavigate();
  const socketRef = useRef<Socket | null>(null);
  const copyToastTimeoutRef = useRef<number | null>(null);
  const storedRoomCode = useAppStore((state) => state.roomCode);
  const playerId = useAppStore((state) => state.playerId);
  const sessionToken = useAppStore((state) => state.sessionToken);
  const clearSession = useAppStore((state) => state.clearSession);
  const roomState = useLobbyStore((state) => state.roomState);
  const socketStatus = useLobbyStore((state) => state.socketStatus);
  const error = useLobbyStore((state) => state.error);
  const lastGameStartedAt = useLobbyStore((state) => state.lastGameStartedAt);
  const setRoomState = useLobbyStore((state) => state.setRoomState);
  const setSocketStatus = useLobbyStore((state) => state.setSocketStatus);
  const setError = useLobbyStore((state) => state.setError);
  const markGameStarted = useLobbyStore((state) => state.markGameStarted);
  const resetLobby = useLobbyStore((state) => state.resetLobby);
  const [isLoading, setIsLoading] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  const [copyToast, setCopyToast] = useState<CopyToast | null>(null);
  const session = useMemo(() => {
    if (!storedRoomCode || !playerId || !sessionToken) {
      return null;
    }

    return { roomCode: storedRoomCode, playerId, sessionToken };
  }, [playerId, sessionToken, storedRoomCode]);
  const normalizedRouteRoomCode = roomCode?.toUpperCase();
  const inviteUrl =
    typeof window === 'undefined' || !roomState
      ? ''
      : `${window.location.origin}/rooms/${roomState.room.code}/join`;
  const isOwnSession = Boolean(session && session.roomCode === normalizedRouteRoomCode);
  const displayedRoomCode = roomState?.room.code ?? normalizedRouteRoomCode ?? '------';

  const clearCopyToastTimer = useCallback(() => {
    if (copyToastTimeoutRef.current === null) {
      return;
    }

    window.clearTimeout(copyToastTimeoutRef.current);
    copyToastTimeoutRef.current = null;
  }, []);

  useEffect(() => {
    if (!session || !isOwnSession) {
      resetLobby();
      return;
    }

    let isActive = true;
    const socket = createSocketClient(session);
    socketRef.current = socket;
    setIsLoading(true);
    setSocketStatus('connecting');
    setError(null);
    setHostNotice(null);
    clearCopyToastTimer();
    setCopyToast(null);

    socket.on('connect', () => {
      setSocketStatus('connected');
      emitSocketAction(socket, 'room:join-socket', { roomCode: session.roomCode }, setRoomState, setError);
    });
    socket.on('disconnect', () => {
      setSocketStatus('disconnected');
    });
    socket.on('connect_error', (connectError) => {
      setSocketStatus('auth-error');
      setError(readSocketErrorMessage(connectError));
    });
    socket.io.on('reconnect_attempt', () => {
      setSocketStatus('reconnecting');
    });
    socket.io.on('reconnect', () => {
      setSocketStatus('connected');
      emitSocketAction(socket, 'room:join-socket', { roomCode: session.roomCode }, setRoomState, setError);
    });
    socket.on('room:state', (nextRoomState: RoomStateResponse) => {
      setRoomState(nextRoomState);
      setError(null);
    });
    socket.on('game:started', () => {
      markGameStarted();
    });
    socket.on('room:host-changed', (payload: HostChangedPayload) => {
      setHostNotice(
        payload.newHostPlayerId === playerId ? 'Права ведущего перешли к вам' : 'Ведущий комнаты изменился'
      );
    });
    socket.on('error', (socketError: SocketErrorPayload) => {
      setError(socketError.message);

      if (socketError.code === 'PLAYER_NOT_FOUND') {
        setSocketStatus('auth-error');
      }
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
        setSocketStatus('auth-error');
        setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить лобби');
      })
      .finally(() => setIsLoading(false));

    return () => {
      isActive = false;
      socket.removeAllListeners();
      socket.io.removeAllListeners();
      socket.disconnect();

      if (socketRef.current === socket) {
        socketRef.current = null;
      }

      clearCopyToastTimer();
    };
  }, [
    clearCopyToastTimer,
    isOwnSession,
    markGameStarted,
    playerId,
    resetLobby,
    session,
    setError,
    setRoomState,
    setSocketStatus
  ]);

  useEffect(() => {
    if (roomState?.game && normalizedRouteRoomCode) {
      navigate(`/rooms/${normalizedRouteRoomCode}/game`);
    }
  }, [lastGameStartedAt, navigate, normalizedRouteRoomCode, roomState?.game]);

  async function handleLeaveLobby(): Promise<void> {
    if (!session) {
      return;
    }

    setIsLeaving(true);
    setError(null);

    try {
      await roomsApi.leaveLobby(session);
      socketRef.current?.disconnect();
      resetLobby();
      clearSession();
      navigate('/');
    } catch (caughtError) {
      setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось выйти из лобби');
    } finally {
      setIsLeaving(false);
    }
  }

  function handleSetReady(): void {
    emitCurrentSocketAction('room:set-ready', { ready: !roomState?.me.isReady });
  }

  function handleChangeTeam(team: Team | null): void {
    emitCurrentSocketAction('room:change-team', { team });
  }

  function handleBecomeSpymaster(team: Team): void {
    emitCurrentSocketAction('room:become-spymaster', { team });
  }

  function handleSetSpymaster(targetPlayerId: string, team: Team): void {
    emitCurrentSocketAction('room:set-spymaster', { playerId: targetPlayerId, team });
  }

  function handleKickPlayer(targetPlayerId: string): void {
    emitCurrentSocketAction('room:kick-player', { playerId: targetPlayerId });
  }

  function handleStartGame(): void {
    emitCurrentSocketAction('room:start-game', { dictionaryCodes: ['general'] });
  }

  async function handleCopyInviteLink(): Promise<void> {
    if (!inviteUrl) {
      return;
    }

    try {
      await navigator.clipboard.writeText(inviteUrl);
      showCopyToast('Ссылка скопирована', 'success');
    } catch {
      showCopyToast('Не удалось скопировать ссылку', 'error');
    }
  }

  function showCopyToast(message: string, variant: CopyToast['variant']): void {
    clearCopyToastTimer();
    setCopyToast({ id: Date.now(), message, variant });
    copyToastTimeoutRef.current = window.setTimeout(() => {
      setCopyToast(null);
      copyToastTimeoutRef.current = null;
    }, 2100);
  }

  function emitCurrentSocketAction(eventName: string, payload: Record<string, unknown>): void {
    if (!socketRef.current || socketStatus !== 'connected') {
      setError('Нет подключения к лобби');
      return;
    }

    emitSocketAction(socketRef.current, eventName, payload, setRoomState, setError);
  }

  if (!session || !isOwnSession) {
    return (
      <section className="page-section">
        <h1>Лобби</h1>
        <p>Для этой комнаты нет сохранённой сессии игрока.</p>
        <div className="actions">
          <Link className="button primary" to={`/rooms/${roomCode ?? ''}/join`}>
            Войти в комнату
          </Link>
          <Link className="button" to="/">
            На главную
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="page-section lobby-section">
      <div className="lobby-title-row">
        <div>
          <p className="eyebrow">Приватная комната</p>
          <div className="room-heading-row">
            <h1>
              Комната <span className="room-code-accent">{displayedRoomCode}</span>
            </h1>
            <button
              aria-label="Скопировать ссылку на комнату"
              className="button icon-button copy-room-button"
              disabled={!inviteUrl}
              title="Скопировать ссылку"
              type="button"
              onClick={handleCopyInviteLink}
            >
              <CopyIcon />
            </button>
          </div>
        </div>
        <span
          aria-label={`Статус соединения: ${socketStatusLabels[socketStatus]}`}
          className={`connection-dot connection-${socketStatus} lobby-connection-dot`}
          role="status"
          title={socketStatusLabels[socketStatus]}
        />
      </div>
      {isLoading && <p>Загружаем состояние комнаты...</p>}
      {error && <p className="error-text">{error}</p>}
      {hostNotice && <p className="status-message">{hostNotice}</p>}
      {roomState && (
        <>
          <div className="lobby-control-panel">
            <div className="lobby-actions">
              <div className="lobby-primary-actions">
                <button
                  className={`button ready-button ${roomState.me.isReady ? 'ready-button-active' : ''}`}
                  type="button"
                  onClick={handleSetReady}
                >
                  {roomState.me.isReady ? 'Не готов' : 'Готов'}
                </button>
                {roomState.me.isHost && (
                  <button className="button start-game-button" type="button" onClick={handleStartGame}>
                    Начать игру
                  </button>
                )}
              </div>
              <button
                aria-label="Выйти из комнаты"
                className="button danger-icon-button icon-button"
                disabled={isLeaving}
                title="Выйти из комнаты"
                type="button"
                onClick={handleLeaveLobby}
              >
                {isLeaving ? '…' : <ExitIcon />}
              </button>
            </div>
          </div>
          {copyToast && (
            <div className={`copy-toast copy-toast-${copyToast.variant}`} key={copyToast.id} role="status">
              {copyToast.message}
            </div>
          )}

          <div className="lobby-grid">
            <TeamPanel
              currentPlayerId={roomState.me.id}
              isHost={roomState.me.isHost}
              players={roomState.players.filter((player) => player.team === 'RED' && player.role !== 'SPECTATOR')}
              team="RED"
              onBecomeSpymaster={handleBecomeSpymaster}
              onChangeTeam={handleChangeTeam}
              onKickPlayer={handleKickPlayer}
              onSetSpymaster={handleSetSpymaster}
            />
            <TeamPanel
              currentPlayerId={roomState.me.id}
              isHost={roomState.me.isHost}
              players={roomState.players.filter((player) => player.team === 'BLUE' && player.role !== 'SPECTATOR')}
              team="BLUE"
              onBecomeSpymaster={handleBecomeSpymaster}
              onChangeTeam={handleChangeTeam}
              onKickPlayer={handleKickPlayer}
              onSetSpymaster={handleSetSpymaster}
            />
            <SpectatorsPanel
              currentPlayerId={roomState.me.id}
              isHost={roomState.me.isHost}
              players={roomState.players.filter((player) => player.role === 'SPECTATOR' || player.team === null)}
              onChangeTeam={handleChangeTeam}
              onKickPlayer={handleKickPlayer}
            />
          </div>
        </>
      )}
    </section>
  );
}

function CopyIcon(): JSX.Element {
  return (
    <svg aria-hidden="true" className="icon-svg" focusable="false" viewBox="0 0 24 24">
      <path
        d="M8 8.6a3.7 3.7 0 0 1 5.2 0l1.1 1.1"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <path
        d="M10.7 14.3a3.7 3.7 0 0 1-5.2 0l-1.1-1.1a3.7 3.7 0 0 1 5.2-5.2l.9.9"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <path
        d="M13.3 9.7a3.7 3.7 0 0 1 5.2 0l1.1 1.1a3.7 3.7 0 0 1-5.2 5.2l-.9-.9"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function ExitIcon(): JSX.Element {
  return (
    <svg aria-hidden="true" className="icon-svg" focusable="false" viewBox="0 0 24 24">
      <path
        d="M10 5H7.5A2.5 2.5 0 0 0 5 7.5v9A2.5 2.5 0 0 0 7.5 19H10"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <path d="M13 8l-4 4 4 4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      <path d="M9 12h10" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}

interface TeamPanelProps {
  currentPlayerId: string;
  isHost: boolean;
  players: PlayerSummary[];
  team: Team;
  onBecomeSpymaster: (team: Team) => void;
  onChangeTeam: (team: Team) => void;
  onKickPlayer: (playerId: string) => void;
  onSetSpymaster: (playerId: string, team: Team) => void;
}

function TeamPanel({
  currentPlayerId,
  isHost,
  players,
  team,
  onBecomeSpymaster,
  onChangeTeam,
  onKickPlayer,
  onSetSpymaster
}: TeamPanelProps): JSX.Element {
  return (
    <section className={`team-panel team-${team.toLowerCase()}`}>
      <div className="team-panel-header">
        <div>
          <h2>{teamLabels[team]}</h2>
          <span className="team-count">{players.length} игроков</span>
        </div>
        <button className="button compact" type="button" onClick={() => onChangeTeam(team)}>
          Выбрать
        </button>
      </div>
      <div className="team-panel-actions">
        <button className="button compact" type="button" onClick={() => onBecomeSpymaster(team)}>
          Стать капитаном
        </button>
      </div>
      <PlayerRows
        currentPlayerId={currentPlayerId}
        isHost={isHost}
        players={players}
        team={team}
        onKickPlayer={onKickPlayer}
        onSetSpymaster={onSetSpymaster}
      />
    </section>
  );
}

interface SpectatorsPanelProps {
  currentPlayerId: string;
  isHost: boolean;
  players: PlayerSummary[];
  onChangeTeam: (team: Team | null) => void;
  onKickPlayer: (playerId: string) => void;
}

function SpectatorsPanel({
  currentPlayerId,
  isHost,
  players,
  onChangeTeam,
  onKickPlayer
}: SpectatorsPanelProps): JSX.Element {
  return (
    <section className="team-panel spectators-panel">
      <div className="team-panel-header">
        <div>
          <h2>Зрители</h2>
          <span className="team-count">{players.length} зрителей</span>
        </div>
        <button className="button compact" type="button" onClick={() => onChangeTeam(null)}>
          В зрители
        </button>
      </div>
      <PlayerRows
        currentPlayerId={currentPlayerId}
        isHost={isHost}
        players={players}
        team={null}
        onKickPlayer={onKickPlayer}
        onSetSpymaster={() => undefined}
      />
    </section>
  );
}

interface PlayerRowsProps {
  currentPlayerId: string;
  isHost: boolean;
  players: PlayerSummary[];
  team: Team | null;
  onKickPlayer: (playerId: string) => void;
  onSetSpymaster: (playerId: string, team: Team) => void;
}

function PlayerRows({
  currentPlayerId,
  isHost,
  players,
  team,
  onKickPlayer,
  onSetSpymaster
}: PlayerRowsProps): JSX.Element {
  if (players.length === 0) {
    return <div className="players-list players-list-empty" aria-hidden="true" />;
  }

  return (
    <div className="players-list">
      {players.map((player) => (
        <div className="player-row lobby-player-row" key={player.id}>
          <span
            aria-label={player.isOnline ? 'В сети' : 'Не в сети'}
            className={`color-swatch color-${player.color} ${
              player.isOnline ? 'player-presence-online' : 'player-presence-offline'
            }`}
            role="img"
            title={player.isOnline ? 'В сети' : 'Не в сети'}
          />
          <span className="player-name">
            {player.displayName}
            {player.id === currentPlayerId && <span className="you-marker">вы</span>}
          </span>
          {player.isHost && <span className="mini-badge mini-badge-host">ведущий</span>}
          {player.role === 'SPYMASTER' && <span className="mini-badge">капитан</span>}
          {player.role === 'SPECTATOR' && <span className="mini-badge mini-badge-muted">зритель</span>}
          <span className={`mini-badge ${player.isReady ? 'mini-badge-ready' : 'mini-badge-waiting'}`}>
            {player.isReady ? 'готов' : 'ждёт'}
          </span>
          {isHost && team && player.role !== 'SPYMASTER' && (
            <button className="button compact" type="button" onClick={() => onSetSpymaster(player.id, team)}>
              Капитан
            </button>
          )}
          {isHost && player.id !== currentPlayerId && (
            <button className="button compact danger" type="button" onClick={() => onKickPlayer(player.id)}>
              Удалить
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function emitSocketAction(
  socket: Socket,
  eventName: string,
  payload: Record<string, unknown>,
  setRoomState: (roomState: RoomStateResponse | null) => void,
  setError: (error: string | null) => void
): void {
  socket.emit(eventName, payload, (ack: SocketAck<RoomStateResponse>) => {
    if (!ack.ok) {
      setError(ack.error.message);
      return;
    }

    if (ack.data) {
      setRoomState(ack.data);
      setError(null);
    }
  });
}

function readSocketErrorMessage(error: Error & { data?: SocketErrorPayload }): string {
  return error.data?.message ?? error.message ?? 'Не удалось подключиться к лобби';
}
