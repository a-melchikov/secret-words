# AGENTS.md

## Назначение

Репозиторий содержит браузерную онлайн-игру `Секретные слова`: русскоязычная командная игра на угадывание слов по приватным комнатам.

Перед любыми изменениями Codex должен прочитать:

1. `docs/00-project-brief.md`
2. `docs/01-game-rules.md`
3. `docs/02-architecture.md`
4. `docs/03-data-model.md`
5. `docs/04-rest-api.md`
6. `docs/05-socket-events.md`
7. `docs/09-backlog.md`

Перед созданием commit также прочитать `docs/14-commit-conventions.md`.

## Стек

Backend:

- Node.js 22 LTS
- TypeScript
- NestJS
- Socket.IO
- Prisma
- PostgreSQL
- Redis

Frontend:

- React
- TypeScript
- Vite
- Zustand
- Socket.IO Client

Deploy:

- Docker Compose
- nginx
- HTTPS на VPS

## Базовые правила реализации

- Backend является authoritative server. Frontend не принимает игровых решений.
- Все игровые действия валидируются на backend.
- Обычные игроки и зрители не должны получать типы закрытых карточек.
- Капитаны получают приватное состояние со скрытой картой.
- Все изменения состояния партии должны сохраняться в PostgreSQL и отражаться в `game_event`.
- Redis использовать для presence, socket mapping, room TTL/rate limit и будущего масштабирования.
- Не использовать бренд, логотипы, оригинальные тексты, официальные словари и визуальные материалы Codenames.
- UI, тексты и словари — на русском языке.
- Код должен быть типизированным, без `any` без необходимости.
- Ошибки игровых действий возвращать структурированно.
- Не добавлять зависимости без явной причины.
- Не делать регистрацию, публичные комнаты, рейтинги, голосовой чат, пользовательские словари, админ-панель, CI/CD и автотесты в MVP, если задача явно не требует обратного.

## Commit rules

- Все commit messages должны соответствовать `docs/14-commit-conventions.md`.
- Использовать формат Conventional Commits: `<type>(<scope>): <summary>`.
- Commit должен содержать один логический набор изменений.
- Не коммитить неотносящиеся изменения без явной просьбы пользователя.

## Команды проекта

После создания каркаса проекта поддерживать команды:

```bash
docker compose up -d --build
docker compose down
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f postgres
docker compose logs -f redis
```

Backend:

```bash
cd backend
npm install
npm run dev
npm run build
npm run lint
npm run typecheck
npm run prisma:migrate
npm run prisma:generate
```

Frontend:

```bash
cd frontend
npm install
npm run dev
npm run build
npm run lint
npm run typecheck
```

## Review criteria

Перед завершением задачи проверить:

- соответствует ли изменение правилам из `docs/01-game-rules.md`;
- не раскрывается ли скрытая карта обычным игрокам;
- все ли socket events описаны в `docs/05-socket-events.md`;
- не нарушена ли модель данных из `docs/03-data-model.md`;
- есть ли обработка reconnect/offline;
- нет ли копирования материалов Codenames;
- сборка backend/frontend проходит без TypeScript-ошибок.
