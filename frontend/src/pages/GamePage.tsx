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
  const blackCardOverlayTimerRef = useRef<number | null>(null);
  const copyToastTimerRef = useRef<number | null>(null);
  const turnOverlayTimerRef = useRef<number | null>(null);
  const lastAnnouncedTurnIdRef = useRef<string | null>(null);
  const historyLoadedRef = useRef(false);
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
  const [pendingSuggestion, setPendingSuggestion] = useState<CardState | null>(null);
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
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [copyToastVariant, setCopyToastVariant] = useState<'success' | 'error'>('success');
  const [blackCardOverlayVisible, setBlackCardOverlayVisible] = useState(false);
  const [turnOverlayTeam, setTurnOverlayTeam] = useState<Team | null>(null);
  const [recentlyRevealedCardId, setRecentlyRevealedCardId] = useState<string | null>(null);
  const [countdownNow, setCountdownNow] = useState(() => Date.now());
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

      if (blackCardOverlayTimerRef.current !== null) {
        window.clearTimeout(blackCardOverlayTimerRef.current);
      }

      if (copyToastTimerRef.current !== null) {
        window.clearTimeout(copyToastTimerRef.current);
      }

      if (turnOverlayTimerRef.current !== null) {
        window.clearTimeout(turnOverlayTimerRef.current);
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
    historyLoadedRef.current = false;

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
      setRecentlyRevealedCardId(payload.cardId);
      if (revealAnimationTimerRef.current !== null) {
        window.clearTimeout(revealAnimationTimerRef.current);
      }
      revealAnimationTimerRef.current = window.setTimeout(() => {
        setRecentlyRevealedCardId(null);
        revealAnimationTimerRef.current = null;
      }, 650);
      if (payload.revealedType === 'ASSASSIN') {
        setBlackCardOverlayVisible(true);

        if (blackCardOverlayTimerRef.current !== null) {
          window.clearTimeout(blackCardOverlayTimerRef.current);
        }

        blackCardOverlayTimerRef.current = window.setTimeout(() => {
          setBlackCardOverlayVisible(false);
          blackCardOverlayTimerRef.current = null;
        }, 3_000);
      }
      setHistoryRefreshKey((value) => value + 1);
    });
    socket.on('game:finished', (payload: { winnerTeam: Team; reason: GameResultReason }) => {
      playSoundEffect('game-finished');
      setActionMessage(`Игра завершена: ${teamLabel(payload.winnerTeam)} победила, ${finishReasonLabel(payload.reason)}`);
      setHistoryRefreshKey((value) => value + 1);
    });
    socket.on('chat:message', (message: ChatMessage) => {
      playSoundEffect('chat-message');
      setChatMessages((messages) => mergeChatMessages(messages, [message]));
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
    let intervalId: number | null = null;

    const loadHistory = (silent: boolean): void => {
      if (!silent) {
        setIsHistoryLoading(true);
      }

      roomsApi
        .getGameHistory(session, currentGameId)
        .then((response) => {
          if (!isActive) {
            return;
          }

          setHistory(response);
          setHistoryError(null);
          historyLoadedRef.current = true;
        })
        .catch((caughtError) => {
          if (!isActive) {
            return;
          }

          setHistoryError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить историю');
        })
        .finally(() => {
          if (isActive && !silent) {
            setIsHistoryLoading(false);
          }
        });
    };

    loadHistory(historyLoadedRef.current);
    intervalId = window.setInterval(() => loadHistory(true), 10_000);

    return () => {
      isActive = false;

      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, [activePanelTab, currentGameId, historyRefreshKey, isOwnSession, session]);

  useEffect(() => {
    historyLoadedRef.current = false;
    setHistory(null);
    setHistoryError(null);
  }, [currentGameId]);

  useEffect(() => {
    if (!session || !isOwnSession || !currentGameId) {
      return;
    }

    let isActive = true;
    const currentTeam = roomState?.me.team ?? null;

    roomsApi
      .getRoomChat(session)
      .then((messages) => {
        if (!isActive) {
          return;
        }

        setChatMessages((currentMessages) =>
          mergeChatMessages(
            messages,
            currentMessages.filter(
              (message) => message.scope === 'GLOBAL' || (currentTeam !== null && message.team === currentTeam)
            )
          )
        );
      })
      .catch((caughtError) => {
        setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить чат');
      });

    return () => {
      isActive = false;
    };
  }, [currentGameId, isOwnSession, roomState?.me.team, session, setError]);

  useEffect(() => {
    const currentTurnId = roomState?.game?.currentTurn?.id ?? null;
    const currentTeam = roomState?.game?.currentTeam ?? null;

    if (!currentTurnId || !currentTeam || roomState?.game?.status !== 'IN_PROGRESS') {
      return;
    }

    if (lastAnnouncedTurnIdRef.current === currentTurnId) {
      return;
    }

    lastAnnouncedTurnIdRef.current = currentTurnId;
    setTurnOverlayTeam(currentTeam);

    if (turnOverlayTimerRef.current !== null) {
      window.clearTimeout(turnOverlayTimerRef.current);
    }

    turnOverlayTimerRef.current = window.setTimeout(() => {
      setTurnOverlayTeam(null);
      turnOverlayTimerRef.current = null;
    }, 2_000);
  }, [roomState?.game?.currentTeam, roomState?.game?.currentTurn?.id, roomState?.game?.status]);

  useEffect(() => {
    lastAnnouncedTurnIdRef.current = null;
  }, [currentGameId]);

  useEffect(() => {
    const deadline = roomState?.game?.currentTurn?.revealDeadlineAt;

    if (!deadline) {
      return;
    }

    setCountdownNow(Date.now());
    const intervalId = window.setInterval(() => setCountdownNow(Date.now()), 500);
    return () => window.clearInterval(intervalId);
  }, [roomState?.game?.currentTurn?.revealDeadlineAt]);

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
  const activeRoomCode = roomState.room.code;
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
  const canSuggestCard =
    game.status === 'IN_PROGRESS' &&
    currentTurn?.phase === 'GUESSING' &&
    roomState.me.role === 'PLAYER' &&
    roomState.me.team === game.currentTeam &&
    !isSelectedGuesser;
  const needsTeamSelection =
    roomState.room.status === 'IN_PROGRESS' && roomState.me.role === 'PLAYER' && roomState.me.team === null;
  const remainingGuesses =
    currentTurn?.hintCount === null || currentTurn?.hintCount === undefined
      ? null
      : Math.max(0, currentTurn.hintCount + 1 - currentTurn.guessesMade);
  const revealCountdownSeconds = currentTurn?.revealDeadlineAt
    ? Math.max(0, Math.ceil((new Date(currentTurn.revealDeadlineAt).getTime() - countdownNow) / 1000))
    : null;
  const isRevealTimeExpired = currentTurn?.phase === 'GUESSING' && revealCountdownSeconds === 0;
  const toastMessage = storeError ?? copyToast ?? actionMessage ?? hostNotice;
  const isToastError = Boolean(storeError) || (Boolean(copyToast) && copyToastVariant === 'error');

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

  function handleSuggestReveal(card: CardState): void {
    setPendingSuggestion(card);
  }

  function handleConfirmReveal(): void {
    if (!pendingReveal) {
      return;
    }

    emitGameAction<RoomStateResponse>('game:confirm-card-reveal', { cardId: pendingReveal.id }, () => {
      setPendingReveal(null);
    });
  }

  function handleConfirmSuggestion(): void {
    if (!pendingSuggestion) {
      return;
    }

    emitGameAction<RoomStateResponse>('game:suggest-card-reveal', { cardId: pendingSuggestion.id }, (nextRoomState) => {
      if (nextRoomState) {
        setRoomState(nextRoomState);
      }

      setPendingSuggestion(null);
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

  function showCopyToast(message: string, variant: 'success' | 'error'): void {
    setCopyToast(message);
    setCopyToastVariant(variant);

    if (copyToastTimerRef.current !== null) {
      window.clearTimeout(copyToastTimerRef.current);
    }

    copyToastTimerRef.current = window.setTimeout(() => {
      setCopyToast(null);
      copyToastTimerRef.current = null;
    }, 3_000);
  }

  function handleCopyInviteLink(): void {
    const inviteUrl = `${window.location.origin}/rooms/${activeRoomCode}/join`;

    if (!navigator.clipboard) {
      showCopyToast('Не удалось скопировать ссылку', 'error');
      return;
    }

    navigator.clipboard
      .writeText(inviteUrl)
      .then(() => showCopyToast('Ссылка скопирована', 'success'))
      .catch(() => showCopyToast('Не удалось скопировать ссылку', 'error'));
  }

  return (
    <section className="game-shell">
      <GameTopBar
        currentTeam={game.currentTeam}
        onCopyInviteLink={handleCopyInviteLink}
        roomCode={activeRoomCode}
        score={game.score}
        socketStatus={socketStatus}
      />
      {toastMessage && (
        <p className={`game-toast ${isToastError ? 'game-toast-error' : ''}`} role="status" aria-live="polite">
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
        revealCountdownSeconds={revealCountdownSeconds}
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
                  (remainingGuesses ?? 0) > 0 &&
                  !isRevealTimeExpired
                }
                canSuggestReveal={canSuggestCard && !card.revealed && !card.suggestedByMe && !isRevealTimeExpired}
                card={card}
                isRecentlyRevealed={recentlyRevealedCardId === card.id}
                key={card.id}
                onRequestReveal={handleRequestReveal}
                onSuggestReveal={handleSuggestReveal}
              />
            ))}
          </div>
        </main>

        <aside className="game-side-rail">
          <TeamRoster
            canSelectGuesser={canSelectGuesser && game.currentTeam === 'RED'}
            canSetSpymaster={roomState.me.isHost}
            currentPlayerId={roomState.me.id}
            onSelectGuesser={handleSelectGuesser}
            onSetSpymaster={handleSetSpymaster}
            players={redPlayers}
            team="RED"
          />
          <TeamRoster
            canSelectGuesser={canSelectGuesser && game.currentTeam === 'BLUE'}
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
            currentTeam={game.currentTeam}
            currentPlayerId={roomState.me.id}
            globalText={globalChatText}
            history={history}
            historyError={historyError}
            isHistoryLoading={isHistoryLoading}
            messages={chatMessages}
            me={roomState.me}
            onGlobalTextChange={setGlobalChatText}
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
        currentTeam={game.currentTeam}
        currentPlayerId={roomState.me.id}
        globalText={globalChatText}
        history={history}
        historyError={historyError}
        isHistoryLoading={isHistoryLoading}
        messages={chatMessages}
        me={roomState.me}
        onGlobalTextChange={setGlobalChatText}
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

      {pendingSuggestion && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true">
            <h2>Посоветовать открыть слово «{pendingSuggestion.word}»?</h2>
            <p>Совет появится отметкой на карточке для вашей команды.</p>
            <div className="actions">
              <button className="button primary" type="button" onClick={handleConfirmSuggestion}>
                Посоветовать
              </button>
              <button className="button" type="button" onClick={() => setPendingSuggestion(null)}>
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {turnOverlayTeam && <TurnTeamOverlay team={turnOverlayTeam} />}
      {blackCardOverlayVisible && <BlackCardRevealOverlay />}
    </section>
  );
}

function TurnTeamOverlay({ team }: { team: Team }): JSX.Element {
  return (
    <div className={`turn-team-overlay turn-team-${team.toLowerCase()}`} aria-live="polite" role="status">
      <div className="turn-team-panel">
        <span>Сейчас ходит</span>
        <strong>{teamLabel(team)}</strong>
      </div>
    </div>
  );
}

function BlackCardRevealOverlay(): JSX.Element {
  return (
    <div className="black-card-reveal-overlay" aria-live="assertive" role="status">
      <div className="black-card-reveal-panel">
        <svg aria-hidden="true" className="black-card-skull" focusable="false" viewBox="0 0 120 120">
          <path
            d="M60 10c-28.4 0-48 20.4-48 48 0 17.6 8.8 31.2 22.5 38.8v9.9c0 4.6 3.7 8.3 8.3 8.3h34.4c4.6 0 8.3-3.7 8.3-8.3v-9.9C99.2 89.2 108 75.6 108 58c0-27.6-19.6-48-48-48Z"
            fill="currentColor"
          />
          <circle cx="42" cy="56" fill="#f8fbfd" r="10" />
          <circle cx="78" cy="56" fill="#f8fbfd" r="10" />
          <path d="M60 66l-7 14h14z" fill="#f8fbfd" />
          <path
            d="M43 91h34M49 91v14M60 91v14M71 91v14"
            fill="none"
            stroke="#f8fbfd"
            strokeLinecap="round"
            strokeWidth="6"
          />
        </svg>
        <strong>Чёрная карта</strong>
        <span>Игра завершена</span>
      </div>
    </div>
  );
}

function GameTopBar({
  currentTeam,
  onCopyInviteLink,
  roomCode,
  score,
  socketStatus
}: {
  currentTeam: Team;
  onCopyInviteLink: () => void;
  roomCode: string;
  score: GameScore;
  socketStatus: SocketStatus;
}): JSX.Element {
  const connectionWarning = socketStatus === 'connected' ? null : socketStatusLabels[socketStatus];

  return (
    <header className="game-topbar">
      <div className="game-title-row">
        <div className="game-room-heading">
          <span className="game-room-label">Комната</span>
          <span className="room-code-accent game-room-code">{roomCode}</span>
          <button
            aria-label="Скопировать ссылку на комнату"
            className="button icon-button copy-room-button game-copy-button"
            title="Скопировать ссылку"
            type="button"
            onClick={onCopyInviteLink}
          >
            <CopyIcon />
          </button>
        </div>
        <span className="game-mobile-turn">{shortTeamLabel(currentTeam)} ходят</span>
      </div>
      <div className="game-meta-row">
        <span className="game-desktop-only">Ход: {teamLabel(currentTeam)}</span>
        <span className="score-pill score-red" aria-label={`Красные ${score.redRevealed} из ${score.redTotal}`}>
          <span className="score-dot" aria-hidden="true" />
          <span className="score-label-full">Красные</span>
          <span className="score-label-short">Красн.</span>
          <strong>
            {score.redRevealed}/{score.redTotal}
          </strong>
        </span>
        <span className="score-pill score-blue" aria-label={`Синие ${score.blueRevealed} из ${score.blueTotal}`}>
          <span className="score-dot" aria-hidden="true" />
          <span className="score-label-full">Синие</span>
          <span className="score-label-short">Син.</span>
          <strong>
            {score.blueRevealed}/{score.blueTotal}
          </strong>
        </span>
        {connectionWarning && <span className={`game-connection-warning game-connection-${socketStatus}`}>{connectionWarning}</span>}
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
  remainingGuesses,
  revealCountdownSeconds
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
  revealCountdownSeconds: number | null;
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
        {currentTurn?.phase === 'GUESSING' && (
          <span className={`turn-timer ${revealCountdownSeconds === 0 ? 'turn-timer-expired' : ''}`}>
            {revealCountdownSeconds === null ? 'Без таймера' : `${revealCountdownSeconds} сек.`}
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
  currentTeam,
  currentPlayerId,
  globalText,
  history,
  historyError,
  isHistoryLoading,
  messages,
  me,
  onGlobalTextChange,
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
  currentTeam: Team;
  currentPlayerId: string;
  globalText: string;
  history: GameHistoryResponse | null;
  historyError: string | null;
  isHistoryLoading: boolean;
  messages: ChatMessage[];
  me: PlayerSummary;
  onGlobalTextChange: (text: string) => void;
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
            canSelectGuesser={canSelectGuesser && currentTeam === 'RED'}
            canSetSpymaster={canSetSpymaster}
            currentPlayerId={currentPlayerId}
            onSelectGuesser={onSelectGuesser}
            onSetSpymaster={onSetSpymaster}
            players={redPlayers}
            team="RED"
          />
          <TeamRoster
            canSelectGuesser={canSelectGuesser && currentTeam === 'BLUE'}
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
            {message.playerTeam && (
              <span className={`chat-team-chip chat-team-${message.playerTeam.toLowerCase()}`}>
                {shortTeamLabel(message.playerTeam)}
              </span>
            )}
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
  isLoading
}: {
  error: string | null;
  history: GameHistoryResponse | null;
  isLoading: boolean;
}): JSX.Element {
  return (
    <section className="history-panel">
      <div className="history-header">
        <h2>История партии</h2>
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
  canSuggestReveal,
  card,
  isRecentlyRevealed,
  onRequestReveal,
  onSuggestReveal
}: {
  canRequestReveal: boolean;
  canSuggestReveal: boolean;
  card: CardState;
  isRecentlyRevealed: boolean;
  onRequestReveal: (card: CardState) => void;
  onSuggestReveal: (card: CardState) => void;
}): JSX.Element {
  const typeClass = card.cardType ? `card-${card.cardType.toLowerCase()}` : 'card-hidden';
  const revealClass = card.revealed ? 'card-revealed' : '';
  const popClass = isRecentlyRevealed ? 'card-pop' : '';
  const suggestionClass = card.suggestedByMe ? 'card-suggested-by-me' : card.suggestionCount ? 'card-suggested' : '';
  const canInteract = canRequestReveal || canSuggestReveal;

  function handleClick(): void {
    if (canRequestReveal) {
      onRequestReveal(card);
      return;
    }

    if (canSuggestReveal) {
      onSuggestReveal(card);
    }
  }

  return (
    <button
      className={`game-card ${typeClass} ${revealClass} ${popClass} ${suggestionClass}`}
      disabled={!canInteract}
      type="button"
      onClick={handleClick}
      title={canSuggestReveal && !canRequestReveal ? 'Посоветовать открыть карточку' : undefined}
    >
      <span className="game-card-word">{card.word}</span>
      {card.suggestionCount && card.suggestionCount > 0 && (
        <span
          className={`card-suggestion-badge ${card.suggestedByMe ? 'card-suggestion-badge-mine' : ''}`}
          aria-label={`Советов команды: ${card.suggestionCount}`}
          title={`Советов команды: ${card.suggestionCount}`}
        >
          {card.suggestionCount}
        </span>
      )}
    </button>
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
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <section className={`team-panel team-${team.toLowerCase()}`}>
      <div className="team-panel-title">
        <div>
          <h2>{shortTeamLabel(team)}</h2>
          <span>{players.length} игроков</span>
        </div>
        <button
          aria-expanded={!isCollapsed}
          className="button compact team-collapse-button"
          type="button"
          onClick={() => setIsCollapsed((value) => !value)}
        >
          {isCollapsed ? 'Показать' : 'Скрыть'}
        </button>
      </div>
      {!isCollapsed && (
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
      )}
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

function getTeamChatDisabledReason(player: PlayerSummary, roomStatus: RoomStateResponse['room']['status']): string | null {
  if (!player.team || player.role === 'SPECTATOR') {
    return 'Командный чат доступен только игрокам команды.';
  }

  if (roomStatus === 'IN_PROGRESS' && player.role === 'SPYMASTER') {
    return 'Капитан во время игры может читать командный чат, но не писать в него.';
  }

  return null;
}

function mergeChatMessages(...messageGroups: ChatMessage[][]): ChatMessage[] {
  const messagesById = new Map<string, ChatMessage>();

  for (const messages of messageGroups) {
    for (const message of messages) {
      messagesById.set(message.id, message);
    }
  }

  return [...messagesById.values()].sort((left, right) => {
    const leftTime = new Date(left.createdAt).getTime();
    const rightTime = new Date(right.createdAt).getTime();
    return leftTime - rightTime;
  });
}

function finishReasonLabel(reason: GameResultReason): string {
  const labels: Record<GameResultReason, string> = {
    ALL_TEAM_CARDS_REVEALED: 'Открыты все карточки команды',
    ASSASSIN_REVEALED: 'Открыта чёрная карта',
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
