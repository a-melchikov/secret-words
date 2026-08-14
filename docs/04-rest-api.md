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
  "isPublic": false,
  "password": "12345",
  "hostName": "Андрей",
  "hostColor": "blue",
  "wordCategory": "SPORT",
  "difficulty": "MEDIUM"
}
```

Для публичной комнаты `isPublic=true`, поле `password` не требуется. Для приватной комнаты пароль обязателен.

Response:

```json
{
  "room": {
    "id": "uuid",
    "code": "AB12CD",
    "status": "LOBBY",
    "isPublic": false,
    "requiresPassword": true,
    "wordCategory": "SPORT",
    "difficulty": "MEDIUM",
    "revealTimeLimitSeconds": null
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

- password required only for private rooms;
- displayName unique in room;
- code length 6;
- host gets host rights.

## GET /api/rooms

Получить список публичных активных комнат.

Response:

```json
[
  {
    "code": "AB12CD",
    "status": "LOBBY",
    "isPublic": true,
    "requiresPassword": false,
    "playersCount": 3,
    "wordCategory": "SPORT",
    "difficulty": "MEDIUM",
    "revealTimeLimitSeconds": 30,
    "createdAt": "2026-06-12T12:00:00Z",
    "lastActivityAt": "2026-06-12T12:05:00Z"
  }
]
```

Rules:

- возвращать только публичные комнаты в статусах `LOBBY` и `IN_PROGRESS`;
- приватные комнаты не показывать.

## GET /api/rooms/:code/public

Получить публичную информацию перед входом.

Response:

```json
{
  "code": "AB12CD",
  "status": "LOBBY",
  "isPublic": false,
  "requiresPassword": true,
  "playersCount": 3,
  "wordCategory": "SPORT",
  "difficulty": "MEDIUM",
  "revealTimeLimitSeconds": null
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

Для публичной комнаты без пароля поле `password` можно не отправлять.

Response:

```json
{
  "room": {
    "id": "uuid",
    "code": "AB12CD",
    "status": "LOBBY",
    "isPublic": false,
    "requiresPassword": true,
    "wordCategory": "SPORT",
    "difficulty": "MEDIUM",
    "revealTimeLimitSeconds": null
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

## GET /api/rooms/:code/chat

Получить последние сообщения чата, доступные текущему игроку.

Auth:

```http
Authorization: Bearer <sessionToken>
X-Player-Id: <playerId>
```

Query:

- `limit` optional, по умолчанию `100`, максимум `200`.

Response:

```json
[
  {
    "id": "uuid",
    "scope": "GLOBAL",
    "team": null,
    "playerTeam": "RED",
    "playerId": "uuid",
    "displayName": "Олег",
    "text": "Привет",
    "createdAt": "2026-06-12T12:00:00Z"
  }
]
```

Rules:

- общий чат возвращается всем участникам комнаты;
- командный чат возвращается только участникам своей команды;
- советы по карточкам не возвращаются как chat messages, они передаются через `room:state` как маркеры карточек.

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

Endpoint возвращает только игровые события партии. Служебные события комнаты, входы/reconnect игроков и обычные сообщения чата остаются во внутреннем event log, но не показываются в пользовательской истории.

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
