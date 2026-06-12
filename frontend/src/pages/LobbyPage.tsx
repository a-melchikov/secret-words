import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../app/store';
import { RoomsApiError, roomsApi, type RoomStateResponse } from '../shared/api/rooms';

export function LobbyPage(): JSX.Element {
  const { roomCode } = useParams();
  const navigate = useNavigate();
  const storedRoomCode = useAppStore((state) => state.roomCode);
  const playerId = useAppStore((state) => state.playerId);
  const sessionToken = useAppStore((state) => state.sessionToken);
  const clearSession = useAppStore((state) => state.clearSession);
  const [roomState, setRoomState] = useState<RoomStateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const session = useMemo(() => {
    if (!storedRoomCode || !playerId || !sessionToken) {
      return null;
    }

    return { roomCode: storedRoomCode, playerId, sessionToken };
  }, [playerId, sessionToken, storedRoomCode]);

  useEffect(() => {
    if (!session || session.roomCode !== roomCode?.toUpperCase()) {
      return;
    }

    setIsLoading(true);
    setError(null);

    roomsApi
      .getMe(session)
      .then(setRoomState)
      .catch((caughtError) => {
        setRoomState(null);
        setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить лобби');
      })
      .finally(() => setIsLoading(false));
  }, [roomCode, session]);

  async function handleLeaveLobby(): Promise<void> {
    if (!session) {
      return;
    }

    setIsLeaving(true);
    setError(null);

    try {
      await roomsApi.leaveLobby(session);
      clearSession();
      navigate('/');
    } catch (caughtError) {
      setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось выйти из лобби');
    } finally {
      setIsLeaving(false);
    }
  }

  if (!session || session.roomCode !== roomCode?.toUpperCase()) {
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
    <section className="page-section">
      <h1>Лобби</h1>
      {isLoading && <p>Загружаем состояние комнаты...</p>}
      {error && <p className="error-text">{error}</p>}
      {roomState && (
        <>
          <div className="room-meta">
            <span>Комната: {roomState.room.code}</span>
            <span>Статус: {roomState.room.status}</span>
            <span>Вы: {roomState.me.displayName}</span>
          </div>

          <div className="players-list">
            {roomState.players.map((player) => (
              <div className="player-row" key={player.id}>
                <span className={`color-swatch color-${player.color}`} />
                <span>{player.displayName}</span>
                <span>{player.isHost ? 'host' : player.role.toLowerCase()}</span>
                <span>{player.isOnline ? 'online' : 'offline'}</span>
              </div>
            ))}
          </div>

          <button className="button" disabled={isLeaving} type="button" onClick={handleLeaveLobby}>
            {isLeaving ? 'Выходим...' : 'Выйти из лобби'}
          </button>
        </>
      )}
    </section>
  );
}
