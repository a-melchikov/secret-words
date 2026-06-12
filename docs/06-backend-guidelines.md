# 06. Backend guidelines

## Framework

Использовать NestJS.

## Module boundaries

### RoomsModule

Отвечает за:

- создание комнаты;
- вход;
- пароль;
- host;
- lobby;
- ready;
- kick;
- room state.

### PlayersModule

Отвечает за:

- player session;
- session token;
- online/offline;
- player color;
- team assignment;
- roles.

### GameModule

Отвечает за:

- старт игры;
- генерацию поля;
- ходы;
- подсказки;
- открытие карточек;
- завершение хода;
- победу/поражение;
- private/public state.

### ChatModule

Отвечает за:

- общий чат;
- командный чат;
- ограничения капитана;
- сохранение сообщений.

### DictionariesModule

Отвечает за:

- встроенные словари;
- категории;
- сложности;
- выбор случайных слов.

### HistoryModule

Отвечает за:

- game event log;
- красивое представление истории.

### PresenceModule

Отвечает за:

- socket connected/disconnected;
- Redis presence;
- host transfer timer.

## Validation

Все входные payload валидировать через DTO.

Ограничения:

- room password: 3–64 символа;
- displayName: 2–32 символа;
- color: whitelist;
- hintWord: 1 слово, 1–64 символа;
- hintCount: 1–25;
- chat text: 1–1000 символов.

## Transactions

Использовать Prisma transactions для:

- startGame;
- setSpymaster;
- giveHint;
- revealCard;
- endTurn;
- finishGame;
- transferHost.

## State builder

Сделать отдельный service:

```ts
GameStateService.buildRoomStateForPlayer(roomCode, playerId)
```

Он должен:

- определить роль игрока;
- определить, является ли игрок host;
- определить, является ли игрок капитаном;
- скрыть cardType для закрытых карточек обычным игрокам;
- показать cardType капитанам;
- показать открытый тип всем после reveal.

## Game rules service

Сделать отдельный service:

```ts
GameRulesService
```

Методы:

- canStartGame
- canSetReady
- canChangeTeam
- canBecomeSpymaster
- canSelectGuesser
- validateHint
- canRevealCard
- resolveRevealOutcome
- checkWinCondition
- shouldEndTurnAfterReveal

## Password/session security

- Пароль комнаты хэшировать через bcrypt/argon2.
- Session token генерировать crypto-random.
- В БД хранить hash session token, не plain token.
- Plain token отдавать только один раз при входе.
- Не логировать token/password.

## Logging

Логировать:

- создание комнаты;
- старт игры;
- game finished;
- системные ошибки;
- socket connect/disconnect;
- host transfer.

Не логировать:

- пароли;
- session token;
- полные payload с секретными данными.

## Error codes

Использовать стабильные коды:

```text
ROOM_NOT_FOUND
ROOM_PASSWORD_REQUIRED
ROOM_PASSWORD_INVALID
ROOM_NOT_IN_LOBBY
PLAYER_NOT_FOUND
PLAYER_NAME_TAKEN
NOT_HOST
NOT_YOUR_TURN
NOT_SPYMASTER
NOT_SELECTED_GUESSER
INVALID_HINT
CARD_ALREADY_REVEALED
MAX_GUESSES_REACHED
GAME_NOT_STARTED
GAME_ALREADY_FINISHED
CHAT_FORBIDDEN
```
