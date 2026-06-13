import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../app/store';
import {
  PLAYER_COLORS,
  RoomsApiError,
  roomsApi,
  type PlayerColor,
  type PublicRoomResponse
} from '../shared/api/rooms';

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

export function JoinRoomPage(): JSX.Element {
  const navigate = useNavigate();
  const { roomCode: routeRoomCode } = useParams();
  const setSession = useAppStore((state) => state.setSession);
  const [code, setCode] = useState(routeRoomCode?.toUpperCase() ?? '');
  const [displayName, setDisplayName] = useState('');
  const [color, setColor] = useState<PlayerColor>('green');
  const [password, setPassword] = useState('');
  const [publicRoom, setPublicRoom] = useState<PublicRoomResponse | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLookupLoading, setIsLookupLoading] = useState(false);
  const [isSubmitLoading, setIsSubmitLoading] = useState(false);
  const normalizedCode = useMemo(() => code.trim().toUpperCase(), [code]);

  useEffect(() => {
    if (normalizedCode.length !== 6) {
      setPublicRoom(null);
      setLookupError(null);
      setIsLookupLoading(false);
      return;
    }

    let isActive = true;
    setIsLookupLoading(true);
    setLookupError(null);

    roomsApi
      .getPublicRoom(normalizedCode)
      .then((response) => {
        if (isActive) {
          setPublicRoom(response);
        }
      })
      .catch((caughtError) => {
        if (isActive) {
          setPublicRoom(null);
          setLookupError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось найти комнату');
        }
      })
      .finally(() => {
        if (isActive) {
          setIsLookupLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [normalizedCode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitError(null);
    setIsSubmitLoading(true);

    try {
      const response = await roomsApi.joinRoom(normalizedCode, {
        password,
        displayName,
        color
      });

      setSession({
        roomCode: response.room.code,
        playerId: response.player.id,
        sessionToken: response.sessionToken
      });
      navigate(`/rooms/${response.room.code}/${response.room.status === 'IN_PROGRESS' ? 'game' : 'lobby'}`);
    } catch (caughtError) {
      setSubmitError(caughtError instanceof RoomsApiError ? caughtError.message : 'Не удалось войти в комнату');
    } finally {
      setIsSubmitLoading(false);
    }
  }

  return (
    <section className="page-section">
      <h1>Вход в комнату</h1>
      <form className="form-panel" onSubmit={handleSubmit}>
        <label className="field">
          <span>Код комнаты</span>
          <input
            autoComplete="off"
            maxLength={6}
            minLength={6}
            required
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
        </label>

        <div className="status-line">
          {normalizedCode.length < 6 && 'Введите код из 6 символов'}
          {isLookupLoading && 'Проверяем комнату...'}
          {lookupError && <span className="error-inline">{lookupError}</span>}
          {publicRoom && `Комната ${publicRoom.code}: игроков ${publicRoom.playersCount}`}
        </div>

        <label className="field">
          <span>Имя игрока</span>
          <input
            autoComplete="nickname"
            minLength={2}
            maxLength={32}
            required
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>

        <fieldset className="field">
          <legend>Цвет игрока</legend>
          <div className="color-grid">
            {PLAYER_COLORS.map((playerColor) => (
              <label className="color-choice" key={playerColor}>
                <input
                  type="radio"
                  name="playerColor"
                  value={playerColor}
                  checked={color === playerColor}
                  onChange={() => setColor(playerColor)}
                />
                <span className={`color-swatch color-${playerColor}`} />
                <span>{colorLabels[playerColor]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="field">
          <span>Пароль комнаты</span>
          <input
            autoComplete="current-password"
            minLength={3}
            maxLength={64}
            required
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        {submitError && <p className="error-text">{submitError}</p>}

        <button className="button primary" disabled={isSubmitLoading || normalizedCode.length !== 6} type="submit">
          {isSubmitLoading ? 'Входим...' : 'Войти в комнату'}
        </button>
      </form>
    </section>
  );
}
