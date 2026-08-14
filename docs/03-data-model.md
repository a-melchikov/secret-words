# 03. Модель данных

## Enums

```ts
enum RoomStatus {
  LOBBY
  IN_PROGRESS
  FINISHED
  ABANDONED
}

enum GameStatus {
  IN_PROGRESS
  FINISHED
  ABANDONED
}

enum Team {
  RED
  BLUE
}

enum PlayerRole {
  PLAYER
  SPYMASTER
  SPECTATOR
}

enum CardType {
  RED
  BLUE
  NEUTRAL
  ASSASSIN
}

enum TurnPhase {
  WAITING_FOR_GUESSER
  WAITING_FOR_HINT
  GUESSING
  ENDED
}

enum ChatChannel {
  GLOBAL
  TEAM
}

enum GameResultReason {
  ALL_TEAM_CARDS_REVEALED
  ASSASSIN_REVEALED
  MANUAL_END
  ABANDONED
}

enum GameEventType {
  ROOM_CREATED
  PLAYER_JOINED
  PLAYER_DISCONNECTED
  PLAYER_RECONNECTED
  PLAYER_READY_CHANGED
  TEAM_CHANGED
  SPYMASTER_SELECTED
  HOST_CHANGED
  GAME_STARTED
  GUESSER_SELECTED
  HINT_GIVEN
  CARD_REVEAL_REQUESTED
  CARD_REVEAL_SUGGESTED
  CARD_REVEALED
  TURN_ENDED
  CHAT_MESSAGE_SENT
  GAME_FINISHED
}

enum DictionaryCategory {
  GENERAL
  ANIMALS
  PLACES
  FOOD
  SPORT
  CINEMA
  LITERATURE
  HISTORY
  SCIENCE
  IT
  MYTHOLOGY
  BRANDS
}

enum DictionaryDifficulty {
  EASY
  MEDIUM
  HARD
}
```

## Key entities

- `Room`
- `Player`
- `Game`
- `Card`
- `Turn`
- `ChatMessage`
- `GameEvent`
- `Dictionary`
- `DictionaryWord`

## Room

Назначение: комната игры. Может быть приватной с паролем или публичной без пароля.

Поля:

- id
- code
- passwordHash nullable
- isPublic
- status
- hostPlayerId
- currentGameId
- wordCategory nullable
- difficulty
- revealTimeLimitSeconds nullable
- createdAt
- updatedAt
- lastActivityAt
- version

## Player

Назначение: игрок в комнате.

Поля:

- id
- roomId
- displayName
- color
- team
- role
- isReady
- isOnline
- sessionTokenHash
- disconnectedAt
- createdAt
- updatedAt

Ограничение:

- `(roomId, displayName)` unique.

## Game

Назначение: конкретная партия в комнате.

Поля:

- id
- roomId
- status: GameStatus
- boardSize
- currentTeam
- currentTurnId
- winnerTeam
- resultReason
- startedAt
- finishedAt
- createdAt
- updatedAt

## Card

Назначение: карточка поля.

Поля:

- id
- gameId
- position
- word
- type
- revealed
- revealedByPlayerId
- revealedAt
- createdAt

Ограничение:

- `(gameId, position)` unique.

## Turn

Назначение: ход команды.

Поля:

- id
- gameId
- team
- phase
- spymasterPlayerId
- guesserPlayerId
- hintWord
- hintCount
- guessesMade
- revealDeadlineAt nullable
- startedAt
- endedAt
- createdAt
- updatedAt

## ChatMessage

Назначение: общий и командный чат.

Поля:

- id
- roomId
- gameId nullable
- playerId
- scope: ChatChannel
- team nullable
- text
- createdAt

Правила:

- `scope=TEAM` требует `team`.
- капитан во время игры не может писать в team chat.

## GameEvent

Назначение: полный event log.

Поля:

- id
- roomId
- gameId nullable
- playerId nullable
- type: GameEventType
- payload jsonb
- createdAt

Индекс:

- `(roomId, createdAt)`
- `(gameId, createdAt)`

## Dictionary

Назначение: набор слов.

Поля:

- id
- code
- name
- description
- language
- enabled
- createdAt
- updatedAt

## DictionaryWord

Назначение: слово словаря.

Поля:

- id
- dictionaryId
- word
- normalizedWord
- category: DictionaryCategory
- difficulty: DictionaryDifficulty
- enabled
- createdAt

Ограничение:

- `(dictionaryId, normalizedWord)` unique.

## Retention

- Завершённые партии хранить до ручного удаления.
- Незапущенные комнаты без активности можно удалять через 24 часа.
- Отключённые игроки сохраняются до конца партии.
