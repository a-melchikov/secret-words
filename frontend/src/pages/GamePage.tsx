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
  type ChatChannel,
  type ChatMessage,
  type GameScore,
  type GameHistoryResponse,
  type GameResultReason,
  type PlayerSummary,
  type RoomStateResponse,
  type Team,
  type TurnState
} from '../shared/api/rooms';
import { playSoundEffect, unlockSoundEffects } from '../shared/lib/sound-effects';
import { createSocketClient } from '../shared/socket/socket-client';
import type { SocketStatus } from '../features/lobby/lobby-store';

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

type GamePanelTab = 'TEAMS' | 'GLOBAL_CHAT' | 'TEAM_CHAT' | 'HISTORY';

const socketStatusLabels: Record<SocketStatus, string> = {
  idle: 'Не подключено',
  connecting: 'Подключаемся...',
  connected: 'Онлайн',
  reconnecting: 'Восстанавливаем соединение...',
  disconnected: 'Соединение потеряно',
  'auth-error': 'Ошибка сессии'
};

export function GamePage(): JSX.Element {
  const { roomCode } = useParams();
  const socketRef = useRef<Socket | null>(null);
  const revealAnimationTimerRef = useRef<number | null>(null);
  const storedRoomCode = useAppStore((state) => state.roomCode);
  const playerId = useAppStore((state) => state.playerId);
  const sessionToken = useAppStore((state) => state.sessionToken);
  const roomState = useLobbyStore((state) => state.roomState);
  const socketStatus = useLobbyStore((state) => state.socketStatus);
  const setRoomState = useLobbyStore((state) => state.setRoomState);
  const setError = useLobbyStore((state) => state.setError);
  const setSocketStatus = useLobbyStore((state) => state.setSocketStatus);
  const storeError = useLobbyStore((state) => state.error);
  const [isLoading, setIsLoading] = useState(false);
  const [hintWord, setHintWord] = useState('');
  const [hintCount, setHintCount] = useState(1);
  const [pendingReveal, setPendingReveal] = useState<CardState | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [activePanelTab, setActivePanelTab] = useState<GamePanelTab>('TEAMS');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [globalChatText, setGlobalChatText] = useState('');
  const [teamChatText, setTeamChatText] = useState('');
  const [history, setHistory] = useState<GameHistoryResponse | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  const [recentlyRevealedCardId, setRecentlyRevealedCardId] = useState<string | null>(null);
  const session = useMemo(() => {
    if (!storedRoomCode || !playerId || !sessionToken) {
      return null;
    }

    return { roomCode: storedRoomCode, playerId, sessionToken };
  }, [playerId, sessionToken, storedRoomCode]);
  const normalizedRoomCode = roomCode?.toUpperCase();
  const isOwnSession = Boolean(session && session.roomCode === normalizedRoomCode);
  const currentGameId = roomState?.game?.id ?? null;

  useEffect(() => {
    window.addEventListener('pointerdown', unlockSoundEffects, { once: true });
    window.addEventListener('keydown', unlockSoundEffects, { once: true });

    return () => {
      window.removeEventListener('pointerdown', unlockSoundEffects);
      window.removeEventListener('keydown', unlockSoundEffects);
    };
  }, []);

  useEffect(
    () => () => {
      if (revealAnimationTimerRef.current !== null) {
        window.clearTimeout(revealAnimationTimerRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!session || !isOwnSession) {
      return;
    }

    let isActive = true;
    const socket = createSocketClient(session);
    socketRef.current = socket;
    setIsLoading(true);
    setSocketStatus('connecting');
    setError(null);
    setHostNotice(null);
    setChatMessages([]);
    setHistory(null);
    setHistoryError(null);

    socket.on('connect', () => {
      setSocketStatus('connected');
      socket.emit('room:join-socket', { roomCode: session.roomCode });
    });
    socket.on('disconnect', () => {
      setSocketStatus('disconnected');
    });
    socket.on('room:state', (nextRoomState: RoomStateResponse) => {
      setRoomState(nextRoomState);
      setError(null);
    });
    socket.on('connect_error', (connectError: Error & { data?: SocketErrorPayload }) => {
      setSocketStatus('auth-error');
      setError(connectError.data?.message ?? connectError.message);
    });
    socket.io.on('reconnect_attempt', () => {
      setSocketStatus('reconnecting');
    });
    socket.io.on('reconnect', () => {
      setSocketStatus('connected');
      socket.emit('room:join-socket', { roomCode: session.roomCode });
    });
    socket.on('error', (socketError: SocketErrorPayload) => {
      setError(socketError.message);

      if (socketError.code === 'PLAYER_NOT_FOUND') {
        setSocketStatus('auth-error');
      }
    });
    socket.on('game:error', (socketError: SocketErrorPayload) => {
      setError(socketError.message);
    });
    socket.on('game:started', () => {
      playSoundEffect('turn-start');
    });
    socket.on('game:turn-ended', () => {
      playSoundEffect('turn-start');
    });
    socket.on('game:card-revealed', (payload: { cardId: string; word: string; revealedType: CardType }) => {
      playSoundEffect('card-reveal');
      setActionMessage(`Открыто: ${payload.word} — ${cardTypeLabel(payload.revealedType)}`);
      setRecentlyRevealedCardId(payload.cardId);
      if (revealAnimationTimerRef.current !== null) {
        window.clearTimeout(revealAnimationTimerRef.current);
      }
      revealAnimationTimerRef.current = window.setTimeout(() => {
        setRecentlyRevealedCardId(null);
        revealAnimationTimerRef.current = null;
      }, 650);
      setHistoryRefreshKey((value) => value + 1);
    });
    socket.on('game:finished', (payload: { winnerTeam: Team; reason: GameResultReason }) => {
      playSoundEffect('game-finished');
      setActionMessage(`Игра завершена: ${teamLabel(payload.winnerTeam)} победила, ${finishReasonLabel(payload.reason)}`);
      setHistoryRefreshKey((value) => value + 1);
    });
    socket.on('chat:message', (message: ChatMessage) => {
      playSoundEffect('chat-message');
      setChatMessages((messages) =>
        messages.some((existingMessage) => existingMessage.id === message.id) ? messages : [...messages, message]
      );
      setHistoryRefreshKey((value) => value + 1);
    });
    socket.on('room:host-changed', (payload: HostChangedPayload) => {
      setHostNotice(payload.newHostPlayerId === playerId ? 'Права ведущего перешли к вам' : 'Ведущий комнаты изменился');
      setHistoryRefreshKey((value) => value + 1);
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
        setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить игру');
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
    };
  }, [isOwnSession, playerId, session, setError, setRoomState, setSocketStatus]);

  useEffect(() => {
    if (!session || !isOwnSession || !currentGameId || activePanelTab !== 'HISTORY') {
      return;
    }

    let isActive = true;
    setIsHistoryLoading(true);
    setHistoryError(null);

    roomsApi
      .getGameHistory(session, currentGameId)
      .then((response) => {
        if (isActive) {
          setHistory(response);
        }
      })
      .catch((caughtError) => {
        if (!isActive) {
          return;
        }

        setHistoryError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить историю');
      })
      .finally(() => {
        if (isActive) {
          setIsHistoryLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [activePanelTab, currentGameId, historyRefreshKey, isOwnSession, session]);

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
  const myTeam = roomState.me.team;
  const redPlayers = roomState.players.filter((player) => player.team === 'RED');
  const bluePlayers = roomState.players.filter((player) => player.team === 'BLUE');
  const currentTurn = game.currentTurn;
  const currentGuesser = currentTurn?.guesserPlayerId
    ? roomState.players.find((player) => player.id === currentTurn.guesserPlayerId) ?? null
    : null;
  const isCurrentSpymaster =
    roomState.me.role === 'SPYMASTER' &&
    roomState.me.team === game.currentTeam &&
    currentTurn?.spymasterPlayerId === roomState.me.id;
  const canSelectGuesser =
    isCurrentSpymaster &&
    (currentTurn?.phase === 'WAITING_FOR_GUESSER' || (currentTurn?.phase === 'GUESSING' && currentGuesser?.isOnline === false));
  const isSelectedGuesser = currentTurn?.guesserPlayerId === roomState.me.id;
  const needsTeamSelection =
    roomState.room.status === 'IN_PROGRESS' && roomState.me.role === 'PLAYER' && roomState.me.team === null;
  const remainingGuesses =
    currentTurn?.hintCount === null || currentTurn?.hintCount === undefined
      ? null
      : Math.max(0, currentTurn.hintCount + 1 - currentTurn.guessesMade);
  const toastMessage = storeError ?? actionMessage ?? hostNotice;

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

  function handleSetSpymaster(selectedPlayerId: string, team: Team): void {
    emitGameAction<RoomStateResponse>('room:set-spymaster', { playerId: selectedPlayerId, team });
  }

  function handleChooseTeam(team: Team): void {
    emitGameAction<RoomStateResponse>('room:change-team', { team }, () => {
      setActionMessage(`Вы присоединились к команде: ${teamLabel(team)}`);
    });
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

  function handleSendChat(scope: ChatChannel): void {
    const text = scope === 'GLOBAL' ? globalChatText : teamChatText;

    if (!text.trim()) {
      setError('Сообщение не должно быть пустым');
      return;
    }

    if (!socketRef.current?.connected) {
      setError('Нет подключения к чату');
      return;
    }

    socketRef.current.emit(
      'chat:send',
      {
        scope,
        text,
        ...(scope === 'TEAM' ? { team: myTeam } : {})
      },
      (ack: SocketAck<ChatMessage>) => {
        if (!ack.ok) {
          setError(ack.error.message);
          return;
        }

        setError(null);

        if (scope === 'GLOBAL') {
          setGlobalChatText('');
        } else {
          setTeamChatText('');
        }
      }
    );
  }

  function refreshHistory(): void {
    setHistoryRefreshKey((value) => value + 1);
  }

  return (
    <section className="game-shell">
      <GameTopBar
        currentTeam={game.currentTeam}
        me={roomState.me}
        roomCode={roomState.room.code}
        score={game.score}
        socketStatus={socketStatus}
      />
      {toastMessage && (
        <p className={`game-toast ${storeError ? 'game-toast-error' : ''}`} role="status" aria-live="polite">
          {toastMessage}
        </p>
      )}

      {needsTeamSelection && (
        <section className="join-team-panel">
          <div>
            <h2>Выберите команду</h2>
            <p>Вы вошли во время партии. После выбора команды капитан сможет выбрать вас угадывающим.</p>
          </div>
          <div className="join-team-actions">
            <button
              className="button primary"
              disabled={socketStatus !== 'connected'}
              type="button"
              onClick={() => handleChooseTeam('RED')}
            >
              За красных
            </button>
            <button
              className="button primary"
              disabled={socketStatus !== 'connected'}
              type="button"
              onClick={() => handleChooseTeam('BLUE')}
            >
              За синих
            </button>
          </div>
        </section>
      )}

      {game.status === 'FINISHED' && (
        <section className="finished-panel compact-finished-panel">
          <h2>{game.winnerTeam ? `${teamLabel(game.winnerTeam)} победила` : 'Игра завершена'}</h2>
          {game.resultReason && <p>{finishReasonLabel(game.resultReason)}</p>}
        </section>
      )}

      <TurnStatusStrip
        currentTurn={currentTurn}
        hintCount={hintCount}
        hintWord={hintWord}
        isCurrentSpymaster={isCurrentSpymaster}
        isSelectedGuesser={isSelectedGuesser}
        onEndTurn={handleEndTurn}
        onGiveHint={handleGiveHint}
        onHintCountChange={setHintCount}
        onHintWordChange={setHintWord}
        remainingGuesses={remainingGuesses}
      />

      <div className="game-layout">
        <main className="board-zone">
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
                isRecentlyRevealed={recentlyRevealedCardId === card.id}
                key={card.id}
                onRequestReveal={handleRequestReveal}
              />
            ))}
          </div>
        </main>

        <aside className="game-side-rail">
          <TeamRoster
            canSelectGuesser={canSelectGuesser}
            canSetSpymaster={roomState.me.isHost}
            currentPlayerId={roomState.me.id}
            onSelectGuesser={handleSelectGuesser}
            onSetSpymaster={handleSetSpymaster}
            players={redPlayers}
            team="RED"
          />
          <TeamRoster
            canSelectGuesser={canSelectGuesser}
            canSetSpymaster={roomState.me.isHost}
            currentPlayerId={roomState.me.id}
            onSelectGuesser={handleSelectGuesser}
            onSetSpymaster={handleSetSpymaster}
            players={bluePlayers}
            team="BLUE"
          />
          <GameActivityPanel
            activeTab={activePanelTab}
            bluePlayers={bluePlayers}
            canSelectGuesser={canSelectGuesser}
            canSetSpymaster={roomState.me.isHost}
            currentPlayerId={roomState.me.id}
            globalText={globalChatText}
            history={history}
            historyError={historyError}
            isHistoryLoading={isHistoryLoading}
            messages={chatMessages}
            me={roomState.me}
            onGlobalTextChange={setGlobalChatText}
            onRefreshHistory={refreshHistory}
            onSelectGuesser={handleSelectGuesser}
            onSendChat={handleSendChat}
            onSetSpymaster={handleSetSpymaster}
            onTabChange={setActivePanelTab}
            onTeamTextChange={setTeamChatText}
            redPlayers={redPlayers}
            roomStatus={roomState.room.status}
            showTeamsTab={false}
            teamText={teamChatText}
            variant="desktop"
          />
        </aside>
      </div>

      <GameActivityPanel
        activeTab={activePanelTab}
        bluePlayers={bluePlayers}
        canSelectGuesser={canSelectGuesser}
        canSetSpymaster={roomState.me.isHost}
        currentPlayerId={roomState.me.id}
        globalText={globalChatText}
        history={history}
        historyError={historyError}
        isHistoryLoading={isHistoryLoading}
        messages={chatMessages}
        me={roomState.me}
        onGlobalTextChange={setGlobalChatText}
        onRefreshHistory={refreshHistory}
        onSelectGuesser={handleSelectGuesser}
        onSendChat={handleSendChat}
        onSetSpymaster={handleSetSpymaster}
        onTabChange={setActivePanelTab}
        onTeamTextChange={setTeamChatText}
        redPlayers={redPlayers}
        roomStatus={roomState.room.status}
        showTeamsTab
        teamText={teamChatText}
        variant="mobile"
      />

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

function GameTopBar({
  currentTeam,
  me,
  roomCode,
  score,
  socketStatus
}: {
  currentTeam: Team;
  me: PlayerSummary;
  roomCode: string;
  score: GameScore;
  socketStatus: SocketStatus;
}): JSX.Element {
  return (
    <header className="game-topbar">
      <div className="game-title-row">
        <strong className="game-brand">Секретные слова</strong>
        <span className="game-code">{roomCode}</span>
        <span className="game-mobile-turn">{shortTeamLabel(currentTeam)} ходят</span>
      </div>
      <div className="game-meta-row">
        <span className="game-desktop-only">Ход: {teamLabel(currentTeam)}</span>
        <span>Вы: {shortRoleLabel(me)}</span>
        <span className="score-pill score-red">К {score.redRevealed}/{score.redTotal}</span>
        <span className="score-pill score-blue">С {score.blueRevealed}/{score.blueTotal}</span>
        <span className={`connection-dot connection-${socketStatus}`} title={socketStatusLabels[socketStatus]} />
      </div>
    </header>
  );
}

function TurnStatusStrip({
  currentTurn,
  hintCount,
  hintWord,
  isCurrentSpymaster,
  isSelectedGuesser,
  onEndTurn,
  onGiveHint,
  onHintCountChange,
  onHintWordChange,
  remainingGuesses
}: {
  currentTurn: TurnState | null;
  hintCount: number;
  hintWord: string;
  isCurrentSpymaster: boolean;
  isSelectedGuesser: boolean;
  onEndTurn: () => void;
  onGiveHint: (event: FormEvent<HTMLFormElement>) => void;
  onHintCountChange: (count: number) => void;
  onHintWordChange: (word: string) => void;
  remainingGuesses: number | null;
}): JSX.Element {
  return (
    <section className="turn-strip">
      <div className="turn-summary">
        <strong>{phaseLabel(currentTurn?.phase ?? 'ENDED')}</strong>
        {currentTurn?.hintWord && currentTurn.hintCount !== null && (
          <span>
            {currentTurn.hintWord} {currentTurn.hintCount} · осталось {remainingGuesses ?? 0}
          </span>
        )}
      </div>
      {isCurrentSpymaster && currentTurn?.phase === 'WAITING_FOR_HINT' && (
        <form className="hint-form" onSubmit={onGiveHint}>
          <input
            minLength={1}
            maxLength={64}
            required
            value={hintWord}
            onChange={(event) => onHintWordChange(event.target.value)}
            placeholder="Подсказка"
          />
          <input
            min={1}
            max={25}
            required
            type="number"
            value={hintCount}
            onChange={(event) => onHintCountChange(Number(event.target.value))}
            aria-label="Количество"
          />
          <button className="button primary compact" type="submit">
            Дать
          </button>
        </form>
      )}
      {(isSelectedGuesser || isCurrentSpymaster) && currentTurn?.phase === 'GUESSING' && (
        <button className="button compact" type="button" onClick={onEndTurn}>
          Завершить
        </button>
      )}
    </section>
  );
}

function GameActivityPanel({
  activeTab,
  bluePlayers,
  canSelectGuesser,
  canSetSpymaster,
  currentPlayerId,
  globalText,
  history,
  historyError,
  isHistoryLoading,
  messages,
  me,
  onGlobalTextChange,
  onRefreshHistory,
  onSelectGuesser,
  onSendChat,
  onSetSpymaster,
  onTabChange,
  onTeamTextChange,
  redPlayers,
  roomStatus,
  showTeamsTab,
  teamText,
  variant
}: {
  activeTab: GamePanelTab;
  bluePlayers: PlayerSummary[];
  canSelectGuesser: boolean;
  canSetSpymaster: boolean;
  currentPlayerId: string;
  globalText: string;
  history: GameHistoryResponse | null;
  historyError: string | null;
  isHistoryLoading: boolean;
  messages: ChatMessage[];
  me: PlayerSummary;
  onGlobalTextChange: (text: string) => void;
  onRefreshHistory: () => void;
  onSelectGuesser: (playerId: string) => void;
  onSendChat: (scope: ChatChannel) => void;
  onSetSpymaster: (playerId: string, team: Team) => void;
  onTabChange: (tab: GamePanelTab) => void;
  onTeamTextChange: (text: string) => void;
  redPlayers: PlayerSummary[];
  roomStatus: RoomStateResponse['room']['status'];
  showTeamsTab: boolean;
  teamText: string;
  variant: 'desktop' | 'mobile';
}): JSX.Element {
  const globalMessages = messages.filter((message) => message.scope === 'GLOBAL');
  const teamMessages = messages.filter((message) => message.scope === 'TEAM' && message.team === me.team);
  const teamChatDisabledReason = getTeamChatDisabledReason(me, roomStatus);
  const resolvedActiveTab = !showTeamsTab && activeTab === 'TEAMS' ? 'GLOBAL_CHAT' : activeTab;

  return (
    <section className={`activity-panel activity-panel-${variant}`}>
      <div className="panel-tabs" role="tablist" aria-label="Чат и история">
        {showTeamsTab && (
          <button
            className={`panel-tab ${resolvedActiveTab === 'TEAMS' ? 'active' : ''}`}
            type="button"
            onClick={() => onTabChange('TEAMS')}
          >
            Команды
          </button>
        )}
        <button
          className={`panel-tab ${resolvedActiveTab === 'GLOBAL_CHAT' ? 'active' : ''}`}
          type="button"
          onClick={() => onTabChange('GLOBAL_CHAT')}
        >
          Чат
        </button>
        <button
          className={`panel-tab ${resolvedActiveTab === 'TEAM_CHAT' ? 'active' : ''}`}
          type="button"
          onClick={() => onTabChange('TEAM_CHAT')}
        >
          Команда
        </button>
        <button
          className={`panel-tab ${resolvedActiveTab === 'HISTORY' ? 'active' : ''}`}
          type="button"
          onClick={() => onTabChange('HISTORY')}
        >
          История
        </button>
      </div>

      {resolvedActiveTab === 'TEAMS' && (
        <div className="mobile-teams-panel">
          <TeamRoster
            canSelectGuesser={canSelectGuesser}
            canSetSpymaster={canSetSpymaster}
            currentPlayerId={currentPlayerId}
            onSelectGuesser={onSelectGuesser}
            onSetSpymaster={onSetSpymaster}
            players={redPlayers}
            team="RED"
          />
          <TeamRoster
            canSelectGuesser={canSelectGuesser}
            canSetSpymaster={canSetSpymaster}
            currentPlayerId={currentPlayerId}
            onSelectGuesser={onSelectGuesser}
            onSetSpymaster={onSetSpymaster}
            players={bluePlayers}
            team="BLUE"
          />
        </div>
      )}
      {resolvedActiveTab === 'GLOBAL_CHAT' && (
        <GlobalChat
          messages={globalMessages}
          onSend={() => onSendChat('GLOBAL')}
          onTextChange={onGlobalTextChange}
          text={globalText}
        />
      )}
      {resolvedActiveTab === 'TEAM_CHAT' && (
        <TeamChat
          disabledReason={teamChatDisabledReason}
          messages={teamMessages}
          onSend={() => onSendChat('TEAM')}
          onTextChange={onTeamTextChange}
          team={me.team}
          text={teamText}
        />
      )}
      {resolvedActiveTab === 'HISTORY' && (
        <HistoryPanel
          history={history}
          isLoading={isHistoryLoading}
          error={historyError}
          onRefresh={onRefreshHistory}
        />
      )}
    </section>
  );
}

function GlobalChat({
  messages,
  onSend,
  onTextChange,
  text
}: {
  messages: ChatMessage[];
  onSend: () => void;
  onTextChange: (text: string) => void;
  text: string;
}): JSX.Element {
  return (
    <section className="chat-panel">
      <ChatMessages emptyText="В общем чате пока тихо." messages={messages} />
      <ChatForm onSend={onSend} onTextChange={onTextChange} placeholder="Сообщение всем" text={text} />
    </section>
  );
}

function TeamChat({
  disabledReason,
  messages,
  onSend,
  onTextChange,
  team,
  text
}: {
  disabledReason: string | null;
  messages: ChatMessage[];
  onSend: () => void;
  onTextChange: (text: string) => void;
  team: Team | null;
  text: string;
}): JSX.Element {
  return (
    <section className="chat-panel">
      <div className="chat-caption">{team ? teamLabel(team) : 'Командный чат'}</div>
      <ChatMessages emptyText="В командном чате пока нет сообщений." messages={messages} />
      {disabledReason && <p className="empty-text">{disabledReason}</p>}
      <ChatForm
        disabled={Boolean(disabledReason)}
        onSend={onSend}
        onTextChange={onTextChange}
        placeholder="Сообщение команде"
        text={text}
      />
    </section>
  );
}

function ChatMessages({ emptyText, messages }: { emptyText: string; messages: ChatMessage[] }): JSX.Element {
  if (messages.length === 0) {
    return <p className="empty-text">{emptyText}</p>;
  }

  return (
    <div className="chat-messages" aria-live="polite">
      {messages.map((message) => (
        <article className="chat-message" key={message.id}>
          <header>
            <strong>{message.displayName}</strong>
            <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
          </header>
          <p>{message.text}</p>
        </article>
      ))}
    </div>
  );
}

function ChatForm({
  disabled = false,
  onSend,
  onTextChange,
  placeholder,
  text
}: {
  disabled?: boolean;
  onSend: () => void;
  onTextChange: (text: string) => void;
  placeholder: string;
  text: string;
}): JSX.Element {
  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSend();
  }

  return (
    <form className="chat-form" onSubmit={handleSubmit}>
      <input
        disabled={disabled}
        maxLength={1000}
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        placeholder={placeholder}
      />
      <button className="button primary compact" disabled={disabled || !text.trim()} type="submit">
        Отправить
      </button>
    </form>
  );
}

function HistoryPanel({
  error,
  history,
  isLoading,
  onRefresh
}: {
  error: string | null;
  history: GameHistoryResponse | null;
  isLoading: boolean;
  onRefresh: () => void;
}): JSX.Element {
  return (
    <section className="history-panel">
      <div className="history-header">
        <h2>История партии</h2>
        <button className="button compact" type="button" onClick={onRefresh}>
          Обновить
        </button>
      </div>
      {isLoading && <p className="empty-text">Загружаем историю...</p>}
      {error && <p className="error-text">{error}</p>}
      {!isLoading && !error && history?.events.length === 0 && <p className="empty-text">История пока пустая.</p>}
      {!isLoading && !error && history && history.events.length > 0 && (
        <ol className="history-list">
          {history.events.map((event) => (
            <li key={`${event.type}-${event.createdAt}-${event.text}`}>
              <time dateTime={event.createdAt}>{formatTime(event.createdAt)}</time>
              <span>{event.text}</span>
            </li>
          ))}
        </ol>
      )}
      {!isLoading && !error && history?.finalBoard && (
        <div className="final-board">
          {history.finalBoard.map((card) => (
            <span className={`final-card card-${card.cardType.toLowerCase()}`} key={card.id}>
              {card.word}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function GameCard({
  canRequestReveal,
  card,
  isRecentlyRevealed,
  onRequestReveal
}: {
  canRequestReveal: boolean;
  card: CardState;
  isRecentlyRevealed: boolean;
  onRequestReveal: (card: CardState) => void;
}): JSX.Element {
  const typeClass = card.cardType ? `card-${card.cardType.toLowerCase()}` : 'card-hidden';
  const revealClass = card.revealed ? 'card-revealed' : '';
  const popClass = isRecentlyRevealed ? 'card-pop' : '';

  return (
    <button
      className={`game-card ${typeClass} ${revealClass} ${popClass}`}
      disabled={!canRequestReveal}
      type="button"
      onClick={() => onRequestReveal(card)}
    >
      <span>{card.word}</span>
    </button>
  );
}

function TeamRoster({
  canSelectGuesser,
  canSetSpymaster,
  currentPlayerId,
  onSelectGuesser,
  onSetSpymaster,
  players,
  team
}: {
  canSelectGuesser: boolean;
  canSetSpymaster: boolean;
  currentPlayerId: string;
  onSelectGuesser: (playerId: string) => void;
  onSetSpymaster: (playerId: string, team: Team) => void;
  players: PlayerSummary[];
  team: Team;
}): JSX.Element {
  return (
    <section className={`team-panel team-${team.toLowerCase()}`}>
      <div className="team-panel-title">
        <h2>{shortTeamLabel(team)}</h2>
        <span>{players.length}</span>
      </div>
      <div className="players-list">
        {players.map((player) => (
          <div className="player-row" key={player.id}>
            <span
              aria-label={player.isOnline ? 'В сети' : 'Не в сети'}
              className={`color-swatch color-${player.color} ${
                player.isOnline ? 'player-presence-online' : 'player-presence-offline'
              }`}
              role="img"
              title={player.isOnline ? `В сети, цвет игрока: ${player.color}` : 'Не в сети'}
            />
            <span className="player-name" title={player.displayName}>
              {player.displayName}
            </span>
            {player.isHost && (
              <span className="mini-badge mini-badge-host" title="Ведущий">
                ведущий
              </span>
            )}
            {player.role === 'SPYMASTER' && (
              <span className="mini-badge" title="Капитан">
                капитан
              </span>
            )}
            {player.id === currentPlayerId && (
              <span className="mini-badge" title="Это вы">
                вы
              </span>
            )}
            {canSelectGuesser && player.role === 'PLAYER' && player.id !== currentPlayerId && player.isOnline && (
              <button className="button compact action-chip" type="button" onClick={() => onSelectGuesser(player.id)}>
                Угадывает
              </button>
            )}
            {canSetSpymaster && player.role !== 'SPYMASTER' && player.isOnline && (
              <button className="button compact action-chip" type="button" onClick={() => onSetSpymaster(player.id, team)}>
                Капитан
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
    WAITING_FOR_GUESSER: 'Выбор угадывающего',
    WAITING_FOR_HINT: 'Подсказка капитана',
    GUESSING: 'Открытие карточек',
    ENDED: 'Ход завершён'
  };

  return labels[phase] ?? 'Ход';
}

function teamLabel(team: Team): string {
  return team === 'RED' ? 'Красная команда' : 'Синяя команда';
}

function shortTeamLabel(team: Team): string {
  return team === 'RED' ? 'Красные' : 'Синие';
}

function shortRoleLabel(player: PlayerSummary): string {
  const role =
    player.role === 'SPYMASTER' ? 'капитан' : player.role === 'SPECTATOR' ? 'зритель' : player.team ? 'игрок' : 'без команды';

  return player.isHost ? `ведущий · ${role}` : role;
}

function getTeamChatDisabledReason(player: PlayerSummary, roomStatus: RoomStateResponse['room']['status']): string | null {
  if (!player.team || player.role === 'SPECTATOR') {
    return 'Командный чат доступен только игрокам команды.';
  }

  if (roomStatus === 'IN_PROGRESS' && player.role === 'SPYMASTER') {
    return 'Капитан во время игры может читать командный чат, но не писать в него.';
  }

  return null;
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

function formatTime(dateTime: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(dateTime));
}
