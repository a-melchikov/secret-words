# 10. Prompts for Codex

Использовать эти prompts последовательно. Перед каждым prompt убедиться, что изменения предыдущего этапа закоммичены или сохранены.

## Prompt 1. Scaffold monorepo

```text
Прочитай AGENTS.md и docs/*.md. Создай каркас монорепозитория для проекта "Секретные слова".

Нужно:
- backend на NestJS + TypeScript;
- frontend на React + TypeScript + Vite;
- Prisma в backend;
- PostgreSQL и Redis в docker-compose;
- nginx reverse proxy;
- .env.example;
- healthcheck endpoint /api/health и /api/health/ready;
- npm scripts для dev/build/lint/typecheck;
- не реализовывай бизнес-логику игры, только рабочий каркас.

После изменений выведи:
- список созданных файлов;
- команды запуска;
- что ещё не реализовано.
```

## Prompt 2. Prisma schema and migrations

```text
Прочитай docs/03-data-model.md и backend/prisma/schema.prisma.
Доведи Prisma schema до рабочего состояния, добавь миграцию и seed базового русского словаря.

Требования:
- модели Room, Player, Game, Card, Turn, ChatMessage, GameEvent, Dictionary, DictionaryWord;
- enum значения из документации;
- уникальные ограничения;
- индексы;
- seed минимум с несколькими десятками слов, чтобы можно было проверить генерацию поля;
- scripts prisma:generate, prisma:migrate, prisma:seed.

Не добавляй пока полный словарь 3000–5000 слов.
```

## Prompt 3. Rooms and sessions

```text
Реализуй REST API комнат по docs/04-rest-api.md.

Нужно:
- POST /api/rooms;
- GET /api/rooms/:code/public;
- POST /api/rooms/:code/join;
- POST /api/rooms/:code/reconnect;
- hash пароля комнаты;
- sessionToken, hash token в БД;
- проверка уникального имени в комнате;
- DTO validation;
- стабильные error codes.

Frontend:
- страницы создания комнаты и входа;
- localStorage для roomCode/playerId/sessionToken;
- базовая навигация.
```

## Prompt 4. Socket.IO lobby

```text
Реализуй Socket.IO lobby по docs/05-socket-events.md.

Нужно:
- handshake auth через roomCode/playerId/sessionToken;
- room:join-socket;
- room:set-ready;
- room:change-team;
- room:become-spymaster;
- room:set-spymaster для host;
- room:kick-player для host в lobby;
- room:state broadcast;
- presence online/offline через Redis;
- frontend lobby UI.

Важно:
- все действия валидируются на backend;
- только host меняет настройки комнаты и запускает игру.
```

## Prompt 5. Game start and private/public state

```text
Реализуй старт игры и генерацию поля.

Нужно:
- room:start-game;
- проверка lobby: команды, капитаны, ready;
- генерация поля 5×5;
- распределение 9/8/7/1;
- случайный выбор первой команды;
- создание Game, Card, Turn;
- GameStateService с разными DTO для капитана и обычного игрока;
- frontend GamePage с полем карточек.

Критично:
- обычным игрокам не отдавать типы закрытых карточек;
- капитанам отдавать скрытую карту.
```

## Prompt 6. Turns and reveal logic

```text
Реализуй игровые ходы.

Нужно:
- game:select-guesser;
- game:give-hint;
- validation подсказки;
- game:confirm-card-reveal;
- confirmation modal на frontend;
- max guesses = hintCount + 1;
- game:end-turn;
- win/loss check;
- game:finished.

Правила:
- угадывает только выбранный игрок;
- капитан не открывает карточки;
- убийца завершает игру поражением;
- открытие противника/нейтральной карточки в MVP НЕ завершает ход автоматически, но реализуй это через конфиг правил.
```

## Prompt 7. Chat and history

```text
Реализуй общий и командный чат, а также историю партии.

Нужно:
- chat:send;
- chat:message;
- ChatMessage persistence;
- team chat только для своей команды;
- капитан во время игры не может писать в team chat;
- GameEvent для всех значимых событий;
- HistoryPanel на frontend;
- GET /api/games/:gameId/history.

История должна показывать события человеческим русским текстом.
```

## Prompt 8. Reconnect and host transfer

```text
Реализуй устойчивый reconnect и обработку отключений.

Нужно:
- reconnect после refresh;
- offline/online indicators;
- отключённый игрок сохраняется до конца партии;
- host transfer через 5 минут offline;
- если отключился капитан до подсказки, host может назначить нового;
- если отключился угадывающий во время хода, капитан может выбрать нового.

Не ломай текущую партию при disconnect.
```

## Prompt 9. Mobile UI and polish

```text
Доработай UI для мобильных устройств.

Нужно:
- поле 5×5 без горизонтального скролла;
- отдельная вкладка/панель для чата;
- отдельная вкладка для истории;
- лёгкая анимация открытия карточек;
- звуки включены по умолчанию;
- copy invite link;
- русские тексты ошибок;
- аккуратные empty/loading states.
```

## Prompt 10. Review

```text
Проведи review проекта по AGENTS.md и docs/11-review-checklist.md.

Проверь:
- скрытая карта не утекает обычным игрокам;
- все игровые действия валидируются backend;
- socket events соответствуют docs/05-socket-events.md;
- REST API соответствует docs/04-rest-api.md;
- Prisma schema соответствует docs/03-data-model.md;
- reconnect работает;
- Docker Compose поднимает проект;
- нет материалов Codenames.

Исправь найденные проблемы.
```
