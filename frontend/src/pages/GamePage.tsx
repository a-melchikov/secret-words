import { useParams } from 'react-router-dom';

export function GamePage(): JSX.Element {
  const { roomCode } = useParams();

  return (
    <section className="page-section">
      <h1>Игра</h1>
      <p>Комната: {roomCode ?? 'не выбрана'}</p>
      <p>Поле и состояние партии будут добавлены после реализации старта игры.</p>
    </section>
  );
}
