import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RoomsApiError,
  roomsApi,
  type PublicRoomListItem
} from '../shared/api/rooms';
import { dictionaryCategoryLabels, dictionaryDifficultyLabels, revealLimitLabel, roomStatusLabel } from '../shared/lib/room-labels';

export function PublicRoomsPage(): JSX.Element {
  const [rooms, setRooms] = useState<PublicRoomListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isActive = true;

    setIsLoading(true);
    setError(null);
    roomsApi
      .listPublicRooms()
      .then((response) => {
        if (isActive) {
          setRooms(response);
        }
      })
      .catch((caughtError) => {
        if (isActive) {
          setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось загрузить комнаты');
        }
      })
      .finally(() => {
        if (isActive) {
          setIsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  return (
    <section className="page-section">
      <div className="page-heading-row">
        <div>
          <p className="eyebrow">Публичные комнаты</p>
          <h1>Комнаты</h1>
        </div>
        <Link className="button primary" to="/create">
          Создать комнату
        </Link>
      </div>

      {isLoading && <p>Загружаем комнаты...</p>}
      {error && <p className="error-text">{error}</p>}
      {!isLoading && !error && rooms.length === 0 && (
        <div className="empty-panel">
          <strong>Публичных комнат пока нет</strong>
          <span>Создайте публичную комнату или войдите по коду в приватную.</span>
        </div>
      )}
      {!isLoading && !error && rooms.length > 0 && (
        <div className="public-rooms-list">
          {rooms.map((room) => (
            <article className="public-room-card" key={room.code}>
              <div>
                <span className="room-code-accent public-room-code">{room.code}</span>
                <p>
                  {roomStatusLabel(room.status)} · {room.playersCount} игроков
                </p>
              </div>
              <div className="public-room-meta">
                <span>{room.wordCategory ? dictionaryCategoryLabels[room.wordCategory] : 'Все темы'}</span>
                <span>{dictionaryDifficultyLabels[room.difficulty]}</span>
                <span>{revealLimitLabel(room.revealTimeLimitSeconds)}</span>
              </div>
              <Link className="button primary compact" to={`/rooms/${room.code}/join`}>
                Войти
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
