import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { RulesButton } from '../shared/ui/RulesModal';

export function AppLayout(): JSX.Element {
  const location = useLocation();
  const isGameRoute = /^\/rooms\/[^/]+\/game$/.test(location.pathname);
  const isHomeRoute = location.pathname === '/';

  return (
    <div className={`app-shell ${isGameRoute ? 'app-shell-game' : ''} ${isHomeRoute ? 'app-shell-home' : ''}`}>
      {!isGameRoute && (
        <header className="topbar">
          <NavLink className="brand" to="/">
            Секретные слова
          </NavLink>
          <nav className="nav-links" aria-label="Основная навигация">
            <NavLink to="/create">Создать</NavLink>
            <NavLink to="/rooms">Комнаты</NavLink>
            <NavLink to="/join">Войти</NavLink>
            <RulesButton className="nav-button" />
          </nav>
        </header>
      )}
      <main className={`page ${isGameRoute ? 'game-page-root' : ''} ${isHomeRoute ? 'home-page-root' : ''}`}>
        <Outlet />
      </main>
    </div>
  );
}
