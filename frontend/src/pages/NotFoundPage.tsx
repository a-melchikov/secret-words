import { Link } from 'react-router-dom';

export function NotFoundPage(): JSX.Element {
  return (
    <section className="page-section">
      <h1>Страница не найдена</h1>
      <Link className="button" to="/">
        На главную
      </Link>
    </section>
  );
}
