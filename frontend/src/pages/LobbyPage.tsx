import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import { useAppStore } from '../app/store';
import { useLobbyStore } from '../features/lobby/lobby-store';
import {
  DICTIONARY_CATEGORIES,
  DICTIONARY_DIFFICULTIES,
  REVEAL_TIME_LIMIT_OPTIONS,
  RoomsApiError,
  roomsApi,
  type DictionaryCategory,
  type DictionaryDifficulty,
  type PlayerSummary,
  type RoomStateResponse,
  type Team
} from '../shared/api/rooms';
import { dictionaryCategoryLabels, dictionaryDifficultyLabels, revealLimitLabel } from '../shared/lib/room-labels';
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

interface ToastNotification {
  id: number;
  message: string;
  variant: 'success' | 'error';
}

function isSameToast(
  left: Pick<ToastNotification, 'message' | 'variant'> | null | undefined,
  right: Pick<ToastNotification, 'message' | 'variant'>
): boolean {
  return Boolean(left && left.message === right.message && left.variant === right.variant);
}

function getToastKey(toast: Pick<ToastNotification, 'message' | 'variant'>): string {
  return `${toast.variant}:${toast.message}`;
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

const roomConnectionLabels = {
  idle: 'Нет связи',
  connecting: 'Подключаемся к комнате...',
  connected: 'В сети',
  reconnecting: 'Восстанавливаем соединение...',
  disconnected: 'Соединение потеряно',
  'auth-error': 'Ошибка сессии'
} as const;

export function LobbyPage(): JSX.Element {
  const { roomCode } = useParams();
  const navigate = useNavigate();
  const socketRef = useRef<Socket | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);
  const toastKeysInFlightRef = useRef(new Set<string>());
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
  const [toastQueue, setToastQueue] = useState<ToastNotification[]>([]);
  const [activeToast, setActiveToast] = useState<ToastNotification | null>(null);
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

  const clearToastTimer = useCallback(() => {
    if (toastTimeoutRef.current === null) {
      return;
    }

    window.clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = null;
  }, []);

  const enqueueToast = useCallback(
    (message: string, variant: ToastNotification['variant']) => {
      const nextToast = { message, variant };
      const nextToastKey = getToastKey(nextToast);

      if (toastKeysInFlightRef.current.has(nextToastKey) || isSameToast(activeToast, nextToast)) {
        return;
      }

      setToastQueue((currentQueue) => {
        if (isSameToast(currentQueue.at(-1), nextToast)) {
          return currentQueue;
        }

        toastIdRef.current += 1;
        toastKeysInFlightRef.current.add(nextToastKey);
        return [...currentQueue, { id: toastIdRef.current, ...nextToast }];
      });
    },
    [activeToast]
  );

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
    clearToastTimer();
    toastKeysInFlightRef.current.clear();
    setActiveToast(null);
    setToastQueue([]);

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

      clearToastTimer();
    };
  }, [
    clearToastTimer,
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
    if (!error) {
      return;
    }

    enqueueToast(error, 'error');
    setError(null);
  }, [enqueueToast, error, setError]);

  useEffect(() => {
    if (activeToast || toastQueue.length === 0) {
      return;
    }

    const [nextToast, ...remainingQueue] = toastQueue;
    setActiveToast(nextToast);
    setToastQueue(remainingQueue);
  }, [activeToast, toastQueue]);

  useEffect(() => {
    if (!activeToast) {
      return;
    }

    clearToastTimer();
    toastTimeoutRef.current = window.setTimeout(() => {
      toastKeysInFlightRef.current.delete(getToastKey(activeToast));
      setActiveToast(null);
      toastTimeoutRef.current = null;
    }, 3000);

    return () => clearToastTimer();
  }, [activeToast, clearToastTimer]);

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
    emitCurrentSocketAction('room:start-game', {});
  }

  function handleUpdateSettings(payload: {
    wordCategory?: DictionaryCategory | null;
    difficulty?: DictionaryDifficulty;
    revealTimeLimitSeconds?: number | null;
  }): void {
    emitCurrentSocketAction('room:update-settings', payload);
  }

  async function handleCopyInviteLink(): Promise<void> {
    if (!inviteUrl) {
      return;
    }

    try {
      await navigator.clipboard.writeText(inviteUrl);
      enqueueToast('Ссылка скопирована', 'success');
    } catch {
      enqueueToast('Не удалось скопировать ссылку', 'error');
    }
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
          <p className="eyebrow">{roomState?.room.isPublic ? 'Публичная комната' : 'Приватная комната'}</p>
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
      </div>
      <RoomConnectionStatus socketStatus={socketStatus} />
      {isLoading && <p>Загружаем состояние комнаты...</p>}
      {hostNotice && <p className="status-message">{hostNotice}</p>}
      {roomState && (
        <>
          <div className="lobby-control-panel">
            <div className="lobby-actions">
              <div className="lobby-primary-actions">
                <button
                  className={`button ready-button ${roomState.me.isReady ? 'ready-button-active' : ''}`}
                  title={roomState.me.isReady ? 'Снять готовность' : 'Подтвердить готовность'}
                  type="button"
                  onClick={handleSetReady}
                >
                  {roomState.me.isReady ? <CheckIcon /> : <ReadyIcon />}
                  {roomState.me.isReady ? 'Готов' : 'Я готов'}
                </button>
                {roomState.me.isHost && (
                  <button className="button start-game-button" type="button" onClick={handleStartGame}>
                    <PlayIcon />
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
          {activeToast && (
            <div
              className={`toast-notification toast-${activeToast.variant}`}
              key={activeToast.id}
              role={activeToast.variant === 'error' ? 'alert' : 'status'}
            >
              <ToastIcon variant={activeToast.variant} />
              <span>{activeToast.message}</span>
            </div>
          )}

          <LobbySettingsPanel
            isHost={roomState.me.isHost}
            room={roomState.room}
            onUpdateSettings={handleUpdateSettings}
          />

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

function LobbySettingsPanel({
  isHost,
  room,
  onUpdateSettings
}: {
  isHost: boolean;
  room: RoomStateResponse['room'];
  onUpdateSettings: (payload: {
    wordCategory?: DictionaryCategory | null;
    difficulty?: DictionaryDifficulty;
    revealTimeLimitSeconds?: number | null;
  }) => void;
}): JSX.Element {
  const categoryText = room.wordCategory ? dictionaryCategoryLabels[room.wordCategory] : 'Все темы';

  return (
    <section className="lobby-settings-panel">
      <div className="lobby-settings-summary">
        <span>{room.isPublic ? 'Публичная' : 'Приватная'}</span>
        <span>{categoryText}</span>
        <span>{dictionaryDifficultyLabels[room.difficulty]}</span>
        <span>{revealLimitLabel(room.revealTimeLimitSeconds)}</span>
      </div>
      {isHost && (
        <div className="lobby-settings-controls">
          <label className="field compact-field">
            <span>Тема</span>
            <select
              value={room.wordCategory ?? ''}
              onChange={(event) =>
                onUpdateSettings({
                  wordCategory: event.target.value ? (event.target.value as DictionaryCategory) : null
                })
              }
            >
              <option value="">Все темы</option>
              {DICTIONARY_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {dictionaryCategoryLabels[category]}
                </option>
              ))}
            </select>
          </label>
          <label className="field compact-field">
            <span>Сложность</span>
            <select
              value={room.difficulty}
              onChange={(event) => onUpdateSettings({ difficulty: event.target.value as DictionaryDifficulty })}
            >
              {DICTIONARY_DIFFICULTIES.map((difficulty) => (
                <option key={difficulty} value={difficulty}>
                  {dictionaryDifficultyLabels[difficulty]}
                </option>
              ))}
            </select>
          </label>
          <label className="field compact-field">
            <span>Открытие</span>
            <select
              value={room.revealTimeLimitSeconds ?? ''}
              onChange={(event) =>
                onUpdateSettings({
                  revealTimeLimitSeconds: event.target.value ? Number(event.target.value) : null
                })
              }
            >
              <option value="">Без ограничения</option>
              {REVEAL_TIME_LIMIT_OPTIONS.map((seconds) => (
                <option key={seconds} value={seconds}>
                  {seconds} секунд
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </section>
  );
}

function RoomConnectionStatus({ socketStatus }: { socketStatus: keyof typeof socketStatusLabels }): JSX.Element | null {
  if (socketStatus === 'connected') {
    return null;
  }

  return (
    <div
      aria-label={`Статус соединения комнаты: ${socketStatusLabels[socketStatus]}`}
      className={`room-connection-banner room-connection-${socketStatus}`}
      role="status"
      title={socketStatusLabels[socketStatus]}
    >
      <SignalIcon />
      <span>{roomConnectionLabels[socketStatus]}</span>
    </div>
  );
}

function SignalIcon(): JSX.Element {
  return (
    <svg aria-hidden="true" className="status-signal-icon" focusable="false" viewBox="0 0 24 24">
      <path d="M5 13.5a7 7 0 0 1 14 0" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
      <path d="M8.5 15.5a3.5 3.5 0 0 1 7 0" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
      <path d="M12 19h.01" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="3" />
    </svg>
  );
}

function ToastIcon({ variant }: { variant: ToastNotification['variant'] }): JSX.Element {
  if (variant === 'success') {
    return (
      <svg aria-hidden="true" className="toast-icon" focusable="false" viewBox="0 0 24 24">
        <circle cx="12" cy="12" fill="currentColor" opacity="0.16" r="10" />
        <path
          d="m7.7 12.2 2.8 2.8 5.8-6.1"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.4"
        />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" className="toast-icon" focusable="false" viewBox="0 0 24 24">
      <path d="M12 4 21 19.5H3L12 4Z" fill="currentColor" opacity="0.16" />
      <path
        d="M12 8.8v5.2m0 3h.01M12 4 21 19.5H3L12 4Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function CheckIcon(): JSX.Element {
  return (
    <svg aria-hidden="true" className="button-glyph" focusable="false" viewBox="0 0 20 20">
      <path d="m4.5 10.4 3.2 3.1 7.8-8" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
    </svg>
  );
}

function ReadyIcon(): JSX.Element {
  return (
    <svg aria-hidden="true" className="button-glyph" focusable="false" viewBox="0 0 20 20">
      <path d="M10 3.3v6.8l4.1 2.4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      <circle cx="10" cy="10" fill="none" r="7" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function PlayIcon(): JSX.Element {
  return (
    <svg aria-hidden="true" className="button-glyph" focusable="false" viewBox="0 0 20 20">
      <path d="M7 4.8v10.4l8-5.2z" fill="currentColor" />
    </svg>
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
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <section className={`team-panel team-${team.toLowerCase()}`}>
      <div className="team-panel-header">
        <div>
          <h2>{teamLabels[team]}</h2>
          <span className="team-count">{players.length} игроков</span>
        </div>
        <div className="team-header-actions">
          <button
            aria-expanded={!isCollapsed}
            className="button compact team-collapse-button"
            type="button"
            onClick={() => setIsCollapsed((value) => !value)}
          >
            {isCollapsed ? 'Показать' : 'Скрыть'}
          </button>
          <button className="button compact" type="button" onClick={() => onChangeTeam(team)}>
            Выбрать
          </button>
        </div>
      </div>
      {!isCollapsed && (
        <>
          <div className="team-panel-actions">
            <button className="button compact team-secondary-action" type="button" onClick={() => onBecomeSpymaster(team)}>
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
        </>
      )}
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
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <section className="team-panel spectators-panel">
      <div className="team-panel-header">
        <div>
          <h2>Зрители</h2>
          <span className="team-count">{players.length} зрителей</span>
        </div>
        <div className="team-header-actions">
          <button
            aria-expanded={!isCollapsed}
            className="button compact team-collapse-button"
            type="button"
            onClick={() => setIsCollapsed((value) => !value)}
          >
            {isCollapsed ? 'Показать' : 'Скрыть'}
          </button>
          <button className="button compact" type="button" onClick={() => onChangeTeam(null)}>
            В зрители
          </button>
        </div>
      </div>
      {!isCollapsed && (
        <PlayerRows
          currentPlayerId={currentPlayerId}
          isHost={isHost}
          players={players}
          team={null}
          onKickPlayer={onKickPlayer}
          onSetSpymaster={() => undefined}
        />
      )}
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
        <div
          className={`player-row lobby-player-row ${player.id === currentPlayerId ? 'lobby-player-row-current' : ''}`}
          key={player.id}
          title={player.id === currentPlayerId ? 'Это вы' : undefined}
        >
          <span
            aria-label={player.isOnline ? 'В сети' : 'Не в сети'}
            className={`color-swatch color-${player.color} ${
              player.isOnline ? 'player-presence-online' : 'player-presence-offline'
            }`}
            role="img"
            title={player.isOnline ? 'В сети' : 'Не в сети'}
          />
          <span className="player-name">{player.displayName}</span>
          {player.isHost && <span className="mini-badge mini-badge-host">ведущий</span>}
          {player.role === 'SPYMASTER' && <span className="mini-badge mini-badge-spymaster">капитан</span>}
          {player.role === 'SPECTATOR' && <span className="mini-badge mini-badge-muted">зритель</span>}
          <span className={`mini-badge ${player.isReady ? 'mini-badge-ready' : 'mini-badge-waiting'}`}>
            {player.isReady ? <CheckIcon /> : <ReadyIcon />}
            {player.isReady ? 'готов' : 'ждёт'}
          </span>
          {isHost && team && player.role !== 'SPYMASTER' && (
            <button
              className="button compact team-secondary-action player-row-action"
              type="button"
              onClick={() => onSetSpymaster(player.id, team)}
            >
              Капитан
            </button>
          )}
          {isHost && player.id !== currentPlayerId && (
            <button
              className="button compact danger player-row-action player-row-action-danger"
              type="button"
              onClick={() => onKickPlayer(player.id)}
            >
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
