# 04. REST API

## Общие правила

REST используется для создания комнаты, входа, reconnect, первичного состояния, словарей, истории и healthcheck. Игровой процесс после входа идёт через Socket.IO.

## Auth/session

Регистрации нет.

После входа backend возвращает:

```json
{
  "playerId": "uuid",
  "sessionToken": "random-token",
  "roomCode": "AB12CD"
}
```

Frontend сохраняет `sessionToken` в localStorage.

Дальнейшие REST-запросы к комнате передают:

```http
Authorization: Bearer <sessionToken>
X-Room-Code: AB12CD
X-Player-Id: <playerId>
```

Socket.IO передаёт эти данные в handshake auth.

## Error response

```json
{
  "code": "ROOM_NOT_FOUND",
  "message": "Комната не найдена",
  "details": {}
}
```

## POST /api/rooms

Создать комнату.

Request:

```json
{
  "password": "12345",
  "hostName": "Андрей",
  "hostColor": "blue"
}
```

Response:

```json
{
  "room": {
    "id": "uuid",
    "code": "AB12CD",
    "status": "LOBBY"
  },
  "player": {
    "id": "uuid",
    "displayName": "Андрей",
    "color": "blue",
    "role": "PLAYER",
    "isHost": true
  },
  "sessionToken": "token"
}
```

Rules:

- password required;
- displayName unique in room;
- code length 6;
- host gets host rights.

## GET /api/rooms/:code/public

Получить публичную информацию перед входом.

Response:

```json
{
  "code": "AB12CD",
  "status": "LOBBY",
  "requiresPassword": true,
  "playersCount": 3
}
```

Не отдавать список игроков, если пользователь ещё не вошёл.

## POST /api/rooms/:code/join

Войти в комнату.

Разрешено для комнат в статусах:

- `LOBBY`;
- `IN_PROGRESS`.

Если комната уже в игре, игрок создаётся как обычный `PLAYER` без команды и после входа выбирает команду на GamePage.

Request:

```json
{
  "password": "12345",
  "displayName": "Олег",
  "color": "green"
}
```

Response:

```json
{
  "room": {
    "id": "uuid",
    "code": "AB12CD",
    "status": "LOBBY"
  },
  "player": {
    "id": "uuid",
    "displayName": "Олег",
    "color": "green",
    "role": "PLAYER",
    "team": null,
    "isHost": false
  },
  "sessionToken": "token"
}
```

Для late join поле `room.status` будет `IN_PROGRESS`.

## POST /api/rooms/:code/reconnect

Восстановить сессию.

Request:

```json
{
  "playerId": "uuid",
  "sessionToken": "token"
}
```

Response:

```json
{
  "ok": true,
  "roomState": {}
}
```

## GET /api/rooms/:code/state

Получить актуальное состояние комнаты. Backend должен вернуть state с учётом роли игрока.

## GET /api/dictionaries

Список словарей.

Response:

```json
[
  {
    "code": "general",
    "name": "Общий",
    "language": "ru",
    "enabled": true
  }
]
```

## GET /api/games/:gameId/history

Получить красивую историю партии.

Response:

```json
{
  "gameId": "uuid",
  "winnerTeam": "RED",
  "events": [
    {
      "type": "HINT_GIVEN",
      "text": "Красная команда: подсказка «море 3»",
      "createdAt": "2026-06-12T12:00:00Z"
    }
  ]
}
```

## GET /api/health

Healthcheck backend.

## GET /api/health/ready

Readiness check:

- PostgreSQL доступен;
- Redis доступен.
