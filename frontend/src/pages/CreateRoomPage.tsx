import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../app/store';
import {
  DICTIONARY_CATEGORIES,
  DICTIONARY_DIFFICULTIES,
  PLAYER_COLORS,
  RoomsApiError,
  roomsApi,
  type DictionaryCategory,
  type DictionaryDifficulty,
  type PlayerColor
} from '../shared/api/rooms';
import { dictionaryCategoryLabels, dictionaryDifficultyLabels } from '../shared/lib/room-labels';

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
  const [isPublic, setIsPublic] = useState(false);
  const [password, setPassword] = useState('');
  const [wordCategory, setWordCategory] = useState<DictionaryCategory | ''>('');
  const [difficulty, setDifficulty] = useState<DictionaryDifficulty>('MEDIUM');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const response = await roomsApi.createRoom({
        isPublic,
        ...(isPublic ? {} : { password }),
        hostName,
        hostColor,
        wordCategory: wordCategory || null,
        difficulty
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
          <span>Ваше имя</span>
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

        <fieldset className="field">
          <legend>Доступ</legend>
          <div className="segmented-control">
            <label>
              <input
                type="radio"
                name="roomVisibility"
                checked={!isPublic}
                onChange={() => setIsPublic(false)}
              />
              <span>Приватная</span>
            </label>
            <label>
              <input type="radio" name="roomVisibility" checked={isPublic} onChange={() => setIsPublic(true)} />
              <span>Публичная</span>
            </label>
          </div>
        </fieldset>

        {!isPublic && (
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
        )}

        <div className="settings-grid">
          <label className="field">
            <span>Тема слов</span>
            <select value={wordCategory} onChange={(event) => setWordCategory(event.target.value as DictionaryCategory | '')}>
              <option value="">Все темы</option>
              {DICTIONARY_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {dictionaryCategoryLabels[category]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Сложность</span>
            <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as DictionaryDifficulty)}>
              {DICTIONARY_DIFFICULTIES.map((level) => (
                <option key={level} value={level}>
                  {dictionaryDifficultyLabels[level]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className="error-text">{error}</p>}

        <button className="button primary" disabled={isLoading} type="submit">
          {isLoading ? 'Создаём...' : 'Создать комнату'}
        </button>
      </form>
    </section>
  );
}
