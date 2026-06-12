import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../app/store';
import { PLAYER_COLORS, RoomsApiError, roomsApi, type PlayerColor } from '../shared/api/rooms';

const colorLabels: Record<PlayerColor, string> = {
  blue: 'Синий',
  green: 'Зелёный',
  red: 'Красный',
  yellow: 'Жёлтый',
  purple: 'Фиолетовый',
  orange: 'Оранжевый',
  pink: 'Розовый',
  teal: 'Бирюзовый'
};

export function CreateRoomPage(): JSX.Element {
  const navigate = useNavigate();
  const setSession = useAppStore((state) => state.setSession);
  const [hostName, setHostName] = useState('');
  const [hostColor, setHostColor] = useState<PlayerColor>('blue');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const response = await roomsApi.createRoom({
        password,
        hostName,
        hostColor
      });

      setSession({
        roomCode: response.room.code,
        playerId: response.player.id,
        sessionToken: response.sessionToken
      });
      navigate(`/rooms/${response.room.code}/lobby`);
    } catch (caughtError) {
      setError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось создать комнату');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="page-section">
      <h1>Создание комнаты</h1>
      <form className="form-panel" onSubmit={handleSubmit}>
        <label className="field">
          <span>Имя host</span>
          <input
            autoComplete="nickname"
            minLength={2}
            maxLength={32}
            required
            value={hostName}
            onChange={(event) => setHostName(event.target.value)}
          />
        </label>

        <fieldset className="field">
          <legend>Цвет игрока</legend>
          <div className="color-grid">
            {PLAYER_COLORS.map((color) => (
              <label className="color-choice" key={color}>
                <input
                  type="radio"
                  name="hostColor"
                  value={color}
                  checked={hostColor === color}
                  onChange={() => setHostColor(color)}
                />
                <span className={`color-swatch color-${color}`} />
                <span>{colorLabels[color]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="field">
          <span>Пароль комнаты</span>
          <input
            autoComplete="new-password"
            minLength={3}
            maxLength={64}
            required
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        {error && <p className="error-text">{error}</p>}

        <button className="button primary" disabled={isLoading} type="submit">
          {isLoading ? 'Создаём...' : 'Создать комнату'}
        </button>
      </form>
    </section>
  );
}
