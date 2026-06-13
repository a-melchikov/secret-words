import { Link } from 'react-router-dom';
import { RulesButton } from '../shared/ui/RulesModal';

export function HomePage(): JSX.Element {
  return (
    <section className="page-section">
      <div className="intro">
        <p className="eyebrow">Онлайн-игра для друзей</p>
        <h1>Секретные слова</h1>
        <p>
          Команды заходят в приватную комнату, капитаны дают подсказки, а угадывающие
          открывают слова на поле 5×5.
        </p>
        <div className="actions">
          <Link className="button primary" to="/create">
            Создать комнату
          </Link>
          <Link className="button" to="/join">
            Войти в комнату
          </Link>
          <RulesButton />
        </div>
      </div>
    </section>
  );
}
