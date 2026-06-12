import { NavLink, Outlet } from 'react-router-dom';

export function AppLayout(): JSX.Element {
  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to="/">
          Секретные слова
        </NavLink>
        <nav className="nav-links" aria-label="Основная навигация">
          <NavLink to="/create">Создать</NavLink>
          <NavLink to="/join">Войти</NavLink>
        </nav>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}
