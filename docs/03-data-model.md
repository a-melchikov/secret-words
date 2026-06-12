# 03. Модель данных

## Enums

```ts
enum RoomStatus {
  LOBBY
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

enum GameResultReason {
  ALL_TEAM_CARDS_REVEALED
  ASSASSIN_REVEALED
  MANUAL_END
  ABANDONED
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

Назначение: приватная комната.

Поля:

- id
- code
- passwordHash
- status
- hostPlayerId
- currentGameId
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
- status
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
- scope: GLOBAL | TEAM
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
- type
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
- category
- difficulty
- enabled
- createdAt

Ограничение:

- `(dictionaryId, normalizedWord)` unique.

## Retention

- Завершённые партии хранить до ручного удаления.
- Незапущенные комнаты без активности можно удалять через 24 часа.
- Отключённые игроки сохраняются до конца партии.
