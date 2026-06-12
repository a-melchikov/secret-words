# 07. Frontend guidelines

## Framework

Использовать:

- React;
- TypeScript;
- Vite;
- Zustand;
- Socket.IO Client.

## UI principles

- Современный минималистичный интерфейс.
- Только нужные элементы.
- Русский язык.
- Мобильная адаптация обязательна.
- На мобильном поле 5×5 должно помещаться без горизонтального скролла.
- Звуки включены по умолчанию.
- Настроек звука в MVP нет.
- Лёгкая анимация открытия карточки.

## Pages

### HomePage

Функции:

- создать комнату;
- войти в комнату по коду/ссылке;
- показать краткие правила.

### CreateRoomPage

Поля:

- имя;
- цвет;
- пароль комнаты.

После создания:

- сохранить `playerId`, `sessionToken`, `roomCode` в localStorage;
- перейти в lobby.

### JoinRoomPage

Поля:

- код комнаты;
- пароль;
- имя;
- цвет.

### LobbyPage

Показывать:

- код комнаты;
- ссылку-приглашение;
- список игроков;
- teams;
- spectators;
- host marker;
- ready statuses;
- captain marker;
- кнопку `Готов`;
- кнопку `Начать игру` для host.

Действия:

- выбрать команду;
- стать капитаном;
- host может сменить капитана;
- host может удалить игрока в lobby.

### GamePage

Основные зоны:

- поле карточек;
- статус текущего хода;
- подсказка;
- счёт команд;
- текущий угадывающий;
- кнопка завершения хода;
- вкладки: чат / командный чат / история;
- мобильная нижняя панель.

Капитан:

- видит скрытую карту;
- даёт подсказку;
- выбирает угадывающего;
- не может открывать карточки;
- не может писать в командный чат.

Обычный игрок:

- видит только публичное состояние;
- если выбран угадывающим, может открыть карточку;
- видит подтверждение перед открытием.

Зритель:

- видит публичное состояние;
- не участвует в ходах.

### GameHistoryPage

Показывать:

- победителя;
- команды;
- подсказки;
- открытые карточки;
- события ходов;
- чат при необходимости.

## State management

Zustand stores:

```text
authStore:
  roomCode
  playerId
  sessionToken

roomStore:
  roomState
  players
  hostPlayerId

gameStore:
  gameState
  cards
  currentTurn

chatStore:
  messages
  activeChatTab

socketStore:
  status
  connect()
  disconnect()
```

## Socket lifecycle

При открытии комнаты:

1. Проверить localStorage.
2. REST reconnect.
3. Socket.IO connect с auth.
4. Subscribe to server events.
5. On disconnect показать offline banner.
6. On reconnect запросить актуальный state.

## Components

```text
shared/ui/Button
shared/ui/Modal
shared/ui/Tabs
shared/ui/Badge
shared/ui/TextInput
shared/ui/Select

features/game/GameBoard
features/game/GameCard
features/game/HintPanel
features/game/TurnPanel
features/game/ScorePanel
features/game/ConfirmRevealModal

features/chat/ChatPanel
features/history/HistoryPanel
features/lobby/TeamPanel
features/lobby/PlayerList
```

## Mobile layout

Desktop:

```text
main area:
  left: game board
  right: turn panel + chat/history
```

Mobile:

```text
top: room/game status
middle: game board
bottom: tabs/chat/history/actions
```

## Styling

Можно использовать CSS Modules или plain CSS.

Не использовать тяжёлый UI-kit в MVP без необходимости.
