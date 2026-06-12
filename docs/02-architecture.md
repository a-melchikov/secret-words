# 02. Архитектура

## Общая схема

```text
Browser
  |
  | REST + Socket.IO
  v
nginx
  |
  v
backend / NestJS
  |
  | Prisma
  v
PostgreSQL

backend
  |
  | presence / socket mapping / rate limit / future pub-sub
  v
Redis
```

## Основные принципы

### Backend authoritative

Frontend не решает:

- можно ли открыть карточку;
- кто сейчас ходит;
- кто может дать подсказку;
- кто может писать в чат;
- кто видит скрытую карту;
- кто победил.

Frontend отправляет намерение. Backend валидирует, сохраняет состояние и рассылает результат.

### Разные состояния для разных ролей

Обычный игрок получает public state:

```json
{
  "word": "Москва",
  "revealed": false,
  "cardType": null
}
```

Капитан получает private state:

```json
{
  "word": "Москва",
  "revealed": false,
  "cardType": "RED"
}
```

Закрытые типы карточек нельзя отдавать обычным игрокам и зрителям.

### Состояние сохраняется в PostgreSQL

PostgreSQL — источник истины для:

- комнат;
- игроков;
- партий;
- карточек;
- ходов;
- сообщений;
- событий;
- словарей.

Redis не должен быть единственным источником состояния игры.

### Event log

Каждое значимое действие сохраняется в `game_event`:

- вход игрока;
- выход/отключение;
- смена команды;
- назначение капитана;
- старт игры;
- подсказка;
- запрос открытия;
- подтверждение открытия;
- открытие карточки;
- завершение хода;
- сообщение чата;
- завершение игры;
- смена host.

## Backend modules

```text
src/
  app.module.ts

  rooms/
    rooms.module.ts
    rooms.controller.ts
    rooms.service.ts
    rooms.repository.ts

  players/
    players.module.ts
    players.service.ts
    player-session.service.ts

  game/
    game.module.ts
    game.gateway.ts
    game.service.ts
    game-rules.service.ts
    game-state.service.ts
    board-generator.service.ts
    turn.service.ts

  chat/
    chat.module.ts
    chat.gateway.ts
    chat.service.ts

  dictionaries/
    dictionaries.module.ts
    dictionaries.controller.ts
    dictionaries.service.ts
    dictionaries.repository.ts

  history/
    history.module.ts
    history.controller.ts
    game-event.service.ts

  presence/
    presence.module.ts
    presence.service.ts

  prisma/
    prisma.module.ts
    prisma.service.ts

  redis/
    redis.module.ts
    redis.service.ts

  common/
    errors/
    dto/
    guards/
    decorators/
    utils/
```

## Frontend modules

```text
src/
  app/
    App.tsx
    router.tsx
    store.ts

  pages/
    HomePage.tsx
    CreateRoomPage.tsx
    JoinRoomPage.tsx
    LobbyPage.tsx
    GamePage.tsx
    GameHistoryPage.tsx

  features/
    room/
    lobby/
    game/
    chat/
    history/
    socket/

  entities/
    player/
    card/
    team/
    turn/

  shared/
    api/
    socket/
    ui/
    lib/
    types/
```

## Data flow

### Join room

1. Пользователь открывает ссылку.
2. Frontend запрашивает публичные данные комнаты.
3. Пользователь вводит пароль, имя и цвет.
4. REST `POST /api/rooms/:code/join`.
5. Backend создаёт игрока и `sessionToken`.
6. Frontend сохраняет `sessionToken` в localStorage.
7. Frontend подключается к Socket.IO с `roomCode`, `playerId`, `sessionToken`.
8. Backend добавляет socket в комнату и рассылает state.

### Game action

1. Frontend отправляет socket event.
2. Gateway извлекает player session.
3. Service открывает транзакцию.
4. Service валидирует действие.
5. Service меняет состояние.
6. Service пишет `game_event`.
7. Service коммитит транзакцию.
8. Gateway рассылает обновлённое состояние.

## Concurrency

Для критичных действий использовать транзакции:

- старт игры;
- выдача подсказки;
- открытие карточки;
- завершение хода;
- завершение игры;
- смена капитана;
- смена host.

На уровне PostgreSQL использовать:

- транзакции;
- optimistic locking через `version` в `game_room`;
- уникальные ограничения;
- idempotency key для повторных socket-событий при необходимости.

## Redis usage

Redis использовать для:

- presence: online/offline;
- socket id → player id;
- room code → active sockets;
- rate limit;
- TTL неактивных незапущенных комнат;
- будущий Socket.IO Redis adapter при масштабировании.

## Error model

Все ошибки игровых действий возвращать в формате:

```json
{
  "code": "NOT_YOUR_TURN",
  "message": "Сейчас ходит другая команда",
  "details": {
    "currentTeam": "RED"
  }
}
```

Ошибки не должны ломать socket connection.

## Security basics

- Пароль комнаты хранить только в виде hash.
- `sessionToken` хранить в БД только в виде hash.
- Не логировать пароли и токены.
- Rate limit на создание комнат и сообщения чата.
- Sanitize/limit chat messages.
- Limit длину имени игрока, подсказки и сообщений.
