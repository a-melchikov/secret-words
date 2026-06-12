import { useParams } from 'react-router-dom';

export function LobbyPage(): JSX.Element {
  const { roomCode } = useParams();

  return (
    <section className="page-section">
      <h1>Лобби</h1>
      <p>Комната: {roomCode ?? 'не выбрана'}</p>
      <p>Realtime lobby будет подключено на этапе Socket.IO.</p>
    </section>
  );
}
