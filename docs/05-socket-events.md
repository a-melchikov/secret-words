# 05. Socket.IO events

## Общие правила

Socket.IO используется для realtime:

- lobby state;
- player presence;
- game actions;
- chat;
- history updates.

Handshake auth:

```ts
{
  roomCode: string;
  playerId: string;
  sessionToken: string;
}
```

Все client events должны возвращать ack:

```ts
type Ack<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: { code: string; message: string; details?: unknown } };
```

## Server rooms

Socket.IO room name:

```text
room:<roomCode>
```

Team room:

```text
room:<roomCode>:team:<RED|BLUE>
```

Private player room:

```text
player:<playerId>
```

## Client → Server events

### room:join-socket

Payload:

```json
{
  "roomCode": "AB12CD"
}
```

### room:set-ready

Payload:

```json
{
  "ready": true
}
```

Rules:

- only in lobby.

### room:change-team

Payload:

```json
{
  "team": "RED"
}
```

Rules:

- in lobby: player can choose team or become spectator with `team: null`;
- during game: only a newly joined `PLAYER` without team can choose `RED` or `BLUE`;
- during game: team choice is one-time;
- during game: `team: null` is rejected.

### room:become-spymaster

Payload:

```json
{
  "team": "RED"
}
```

Rules:

- only in lobby;
- one spymaster per team.

### room:set-spymaster

Host changes spymaster.

Payload:

```json
{
  "team": "RED",
  "playerId": "uuid"
}
```

Rules:

- only host;
- player must be in team.

### room:kick-player

Payload:

```json
{
  "playerId": "uuid"
}
```

Rules:

- only host;
- only in lobby.

### room:update-settings

Host меняет настройки комнаты до старта игры.

Payload:

```json
{
  "wordCategory": "SPORT",
  "difficulty": "MEDIUM",
  "revealTimeLimitSeconds": 30
}
```

Rules:

- only host;
- only in lobby;
- `wordCategory` can be `null` for all themes;
- `revealTimeLimitSeconds` can be `null` for unlimited time or one of `15`, `30`, `45`, `60`, `90`, `120`;
- broadcast fresh `room:state`.

### room:start-game

Payload:

```json
{}
```

Rules:

- only host;
- all non-spectator players except host ready;
- host pressing `room:start-game` counts as host ready;
- red and blue teams have players;
- both teams have spymasters;
- enough words for saved room theme/difficulty;
- game uses saved room settings, not client-provided dictionary settings.

### game:select-guesser

Payload:

```json
{
  "playerId": "uuid"
}
```

Rules:

- only current team spymaster;
- selected player must be in current team;
- selected player must not be spymaster;
- current phase `WAITING_FOR_GUESSER`.

### game:give-hint

Payload:

```json
{
  "word": "море",
  "count": 3
}
```

Rules:

- only current team spymaster;
- current phase `WAITING_FOR_HINT`;
- word is one word;
- count >= 1;
- no exact match with board words.
- no likely same-root match with board words.

### game:request-card-reveal

Payload:

```json
{
  "cardId": "uuid"
}
```

Rules:

- only selected guesser;
- current phase `GUESSING`;
- card not revealed.

### game:suggest-card-reveal

Payload:

```json
{
  "cardId": "uuid"
}
```

Rules:

- only during `GUESSING`;
- only ordinary `PLAYER` of the current team;
- selected guesser cannot suggest to themselves;
- spymaster and spectators cannot suggest;
- card must be closed;
- if room reveal timer is enabled, deadline must not be expired;
- creates `CARD_REVEAL_SUGGESTED` game event;
- ack returns fresh `room:state`;
- state includes team-only card markers `suggestionCount` and `suggestedByMe`;
- one player counts once per card in the current turn;
- does not reveal `cardType`.

### game:confirm-card-reveal

Payload:

```json
{
  "cardId": "uuid"
}
```

Rules:

- only selected guesser;
- current phase `GUESSING`;
- card not revealed;
- guessesMade < hintCount + 1;
- after successful reveal, if guessesMade reaches `hintCount + 1`, backend ends the turn automatically unless the game has finished.
- if room reveal timer is enabled, deadline must not be expired;
- after successful reveal, deadline resets for the next card.

### game:end-turn

Payload:

```json
{}
```

Rules:

- selected guesser or current team spymaster can end turn;
- current phase `GUESSING`.
- if room reveal timer is enabled and deadline expires, backend can end turn automatically.

### chat:send

Global chat:

```json
{
  "scope": "GLOBAL",
  "text": "Привет"
}
```

Team chat:

```json
{
  "scope": "TEAM",
  "team": "RED",
  "text": "Давайте попробуем Москва"
}
```

Rules:

- captain cannot write to team chat during game;
- message max length 1000;
- trim empty messages;
- server chat message payload includes `playerTeam` so global chat can show sender team color.

## Server → Client events

### room:state

Полное актуальное состояние с учётом роли получателя.

Important:

- обычным игрокам не отправлять закрытые cardType;
- капитанам отправлять cardType.
- `room` includes `isPublic`, `requiresPassword`, `wordCategory`, `difficulty`, `revealTimeLimitSeconds`;
- `currentTurn.revealDeadlineAt` is ISO string when reveal timer is active, otherwise `null`.

### room:player-joined

```json
{
  "playerId": "uuid",
  "displayName": "Олег"
}
```

### room:player-left

```json
{
  "playerId": "uuid"
}
```

### room:player-presence-changed

```json
{
  "playerId": "uuid",
  "isOnline": false
}
```

### room:host-changed

```json
{
  "oldHostPlayerId": "uuid",
  "newHostPlayerId": "uuid"
}
```

### chat:message

```json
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
```

### game:started

```json
{
  "gameId": "uuid",
  "boardSize": 5,
  "currentTeam": "RED"
}
```

### game:guesser-selected

```json
{
  "team": "RED",
  "playerId": "uuid"
}
```

### game:hint-given

```json
{
  "team": "RED",
  "word": "море",
  "count": 3,
  "spymasterPlayerId": "uuid"
}
```

### game:card-revealed

Payload for normal players:

```json
{
  "cardId": "uuid",
  "word": "Москва",
  "revealed": true,
  "revealedType": "RED",
  "revealedByPlayerId": "uuid"
}
```

After reveal, type can be public.

### game:turn-ended

```json
{
  "previousTeam": "RED",
  "nextTeam": "BLUE"
}
```

### game:finished

```json
{
  "winnerTeam": "RED",
  "reason": "ALL_TEAM_CARDS_REVEALED"
}
```

### chat:message

```json
{
  "id": "uuid",
  "scope": "GLOBAL",
  "team": null,
  "playerId": "uuid",
  "displayName": "Олег",
  "text": "Привет",
  "createdAt": "2026-06-12T12:00:00Z"
}
```

### error

Использовать только для async errors без ack.

```json
{
  "code": "NOT_YOUR_TURN",
  "message": "Сейчас ходит другая команда",
  "details": {}
}
```
