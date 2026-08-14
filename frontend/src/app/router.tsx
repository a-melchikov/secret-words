import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { CreateRoomPage } from '../pages/CreateRoomPage';
import { GamePage } from '../pages/GamePage';
import { HomePage } from '../pages/HomePage';
import { JoinRoomPage } from '../pages/JoinRoomPage';
import { LobbyPage } from '../pages/LobbyPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PublicRoomsPage } from '../pages/PublicRoomsPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'create', element: <CreateRoomPage /> },
      { path: 'join', element: <JoinRoomPage /> },
      { path: 'rooms', element: <PublicRoomsPage /> },
      { path: 'rooms/:roomCode/join', element: <JoinRoomPage /> },
      { path: 'rooms/:roomCode/lobby', element: <LobbyPage /> },
      { path: 'rooms/:roomCode/game', element: <GamePage /> },
      { path: '*', element: <NotFoundPage /> }
    ]
  }
]);
