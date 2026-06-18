# 09. Backlog

## Phase 0. Repository scaffold

Цель: подготовить основу монорепозитория.

Tasks:

1. Создать `backend` NestJS project.
2. Создать `frontend` React/Vite project.
3. Настроить Docker Compose.
4. Настроить nginx для frontend/backend/socket.
5. Подключить PostgreSQL.
6. Подключить Redis.
7. Настроить Prisma.
8. Создать базовые env-файлы.
9. Добавить healthchecks.
10. Добавить lint/typecheck scripts.

Acceptance:

- `docker compose up -d --build` поднимает все сервисы.
- Backend отвечает на `/api/health`.
- Frontend открывается.
- Backend видит PostgreSQL и Redis.

## Phase 1. Database and dictionaries

Tasks:

1. Реализовать Prisma schema.
2. Создать миграцию.
3. Создать seed для словаря.
4. Реализовать `DictionariesModule`.
5. Добавить выбор 25 случайных слов.

Acceptance:

- Prisma migration проходит.
- Seed создаёт общий словарь.
- API возвращает список словарей.
- Backend может выбрать 25 уникальных слов.

## Phase 2. Rooms and sessions

Tasks:

1. `POST /api/rooms`.
2. `GET /api/rooms/:code/public`.
3. `POST /api/rooms/:code/join`.
4. `POST /api/rooms/:code/reconnect`.
5. Hash пароля.
6. Hash session token.
7. LocalStorage frontend integration.

Acceptance:

- Комнату можно создать.
- В комнату можно войти по паролю.
- Нельзя войти с занятым именем.
- Reconnect работает после обновления страницы.

## Phase 3. Socket connection and lobby

Tasks:

1. Socket.IO gateway.
2. Handshake auth.
3. room state broadcast.
4. ready status.
5. choose team.
6. become spymaster.
7. host set spymaster.
8. host kick in lobby.
9. frontend lobby UI.

Acceptance:

- Несколько вкладок видят общий lobby state.
- Ready/team/captain обновляются realtime.
- Host может стартовать только при валидном lobby.

## Phase 4. Game start and board

Tasks:

1. Board generator.
2. Card distribution 5×5.
3. Current team selection.
4. Create game/cards/turn.
5. Public/private state builder.
6. Game board UI.
7. Spymaster private view.

Acceptance:

- Host запускает игру.
- Все видят поле.
- Капитаны видят скрытые типы.
- Обычные игроки не получают типы закрытых карточек.

## Phase 5. Turns

Tasks:

1. Select guesser.
2. Give hint.
3. Validate hint.
4. Confirm card reveal.
5. Resolve reveal outcome.
6. End turn manually.
7. Check win/loss.
8. Game finished state.

Acceptance:

- Капитан выбирает угадывающего.
- Капитан даёт подсказку.
- Только выбранный угадывающий открывает карточки.
- Есть подтверждение открытия.
- Максимум открытий `hintCount + 1`.
- Чёрная карта завершает игру поражением.
- Открытие всех карточек команды завершает игру победой.

## Phase 6. Chat and history

Tasks:

1. Global chat.
2. Team chat.
3. Captain cannot write team chat during game.
4. Save messages.
5. Save game events.
6. History panel.
7. Game history API.

Acceptance:

- Чат работает realtime.
- Team chat видит только команда.
- Капитан не может писать в team chat во время игры.
- История показывает подсказки, открытия, победителя.

## Phase 7. Reconnect and presence

Tasks:

1. Online/offline presence.
2. Reconnect by token.
3. Host transfer after 5 minutes.
4. Spymaster replacement by host.
5. Guesser replacement by captain.
6. UI indicators.

Acceptance:

- Обновление страницы не ломает игру.
- Offline игрок показывается как offline.
- Host права переходят через 5 минут.
- Отключённый игрок сохраняется до конца партии.

## Phase 8. Mobile and polish

Tasks:

1. Responsive game board.
2. Mobile tabs for chat/history.
3. Sounds enabled by default.
4. Card reveal animation.
5. Copy invite link.
6. Basic empty/error states.

Acceptance:

- 5×5 помещается на телефоне без горизонтального скролла.
- Чат/история доступны на мобильном.
- UI не перегружен.

## Out of MVP

- registration;
- public rooms;
- ratings;
- voice chat;
- custom dictionaries;
- admin panel;
- CI/CD;
- automated tests;
- monetization;
- 4×4/6×6 fields;
- 1×1 mode.
