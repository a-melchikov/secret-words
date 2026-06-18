# 10. Prompts for Codex

Документ содержит последовательный сценарий разработки проекта **«Секретные слова»** через Codex/GPT-5.5.

Используй prompts по порядку. Не вставляй весь файл в Codex одним сообщением. Один prompt = один этап разработки = один проверенный commit.

## 10.1. Общие правила работы с prompts

Перед каждым prompt:

1. Убедись, что предыдущие изменения закоммичены или сохранены.
2. Проверь чистоту рабочей директории:

```bash
git status
```

3. Запускай Codex из корня репозитория.
4. Не разрешай Codex менять игровые правила без явного обновления `docs/13-decision-log.md`.
5. После каждого prompt проверяй diff, сборку и соответствие документации.

Базовый цикл:

```bash
git status
# запустить Codex и дать очередной prompt

git diff
docker compose config
# выполнить проверки, которые предложит Codex

git add .
git commit -m "<type(scope): message>"
```

## 10.2. Общий блок, который можно добавлять к любому prompt

```text
Обязательные правила для выполнения задачи:

1. Сначала прочитай AGENTS.md и релевантные файлы из docs/*.md.
2. Перед изменениями кратко опиши план работ.
3. Не реализовывай функциональность вне текущего prompt.
4. Не меняй игровые правила без явного обновления docs/13-decision-log.md.
5. Не добавляй регистрацию, публичные комнаты, рейтинги, голосовой чат, пользовательские словари, админ-панель, CI/CD и автотесты, если этого нет в prompt.
6. Backend является authoritative server: frontend не принимает игровых решений.
7. Обычным игрокам нельзя отдавать типы закрытых карточек даже в JSON/WebSocket payload.
8. Все игровые действия должны валидироваться на backend.
9. Пароль комнаты обязателен.
10. Имена игроков уникальны в комнате и не меняются после входа.
11. Если задача слишком большая, разбей её на несколько безопасных патчей и выполни только первый логичный патч.
12. После изменений запусти доступные проверки build/lint/typecheck. Если зависимости не установлены или команда недоступна, явно напиши почему.
13. В конце выведи:
    - список изменённых файлов;
    - какие команды запущены;
    - результат проверок;
    - что проверить вручную;
    - какие ограничения/риски остались.
```

---

# Prompt 0. Repository preflight

Используй этот prompt один раз перед началом разработки, если репозиторий только создан из подготовленного архива.

```text
Прочитай AGENTS.md, README.md и все файлы docs/*.md.

Задача: провести preflight-проверку репозитория перед началом разработки.

Нужно:
- проверить, что структура репозитория соответствует README.md и AGENTS.md;
- проверить, что документы docs/*.md не противоречат друг другу;
- отдельно проверить правила игры:
  - название: «Секретные слова»;
  - первая версия: только командный режим;
  - поле MVP: 5×5;
  - распределение: 9/8/7/1;
  - приватные комнаты по ссылке;
  - пароль комнаты обязателен;
  - код комнаты 6 символов;
  - имя игрока уникально в комнате;
  - имя после входа не меняется;
  - max guesses = hintCount + 1;
  - капитан не открывает карточки;
  - чёрная карта завершает игру поражением;
  - открытие противника/нейтральной карточки в MVP не завершает ход автоматически, но должно быть конфигурируемым правилом;
- проверить, что в документации нет упоминаний использования бренда, графики, словарей или текстов Codenames.

Ограничения:
- не писать код;
- не создавать backend/frontend;
- не менять правила игры;
- если найдены противоречия, предложить минимальный patch только в документации.

После проверки выведи:
- найденные проблемы;
- предлагаемые исправления;
- список файлов, которые нужно изменить;
- если всё корректно, явно напиши, что можно переходить к Prompt 1.
```

---

# Prompt 1. Scaffold monorepo

```text
Прочитай AGENTS.md, README.md и docs/*.md.

Задача: создать рабочий каркас монорепозитория для проекта «Секретные слова».

Нужно создать/настроить:

Backend:
- NestJS + TypeScript;
- Node.js 22 LTS;
- Prisma в backend;
- ConfigModule/env validation;
- HealthModule;
- PrismaModule/PrismaService;
- базовую структуру модулей без бизнес-логики:
  - rooms;
  - players;
  - game;
  - chat;
  - dictionaries;
  - history;
  - socket;
- REST prefix /api;
- endpoints:
  - GET /api/health;
  - GET /api/health/ready;
- npm scripts:
  - dev;
  - build;
  - lint;
  - typecheck;
  - start;
  - start:prod;
  - prisma:generate;
  - prisma:migrate;
  - prisma:seed.

Frontend:
- React + TypeScript + Vite;
- Zustand;
- Socket.IO Client;
- React Router;
- базовую структуру:
  - app;
  - pages;
  - features;
  - entities;
  - shared/api;
  - shared/ui;
  - shared/lib;
- страницы-заглушки:
  - HomePage;
  - CreateRoomPage;
  - JoinRoomPage;
  - LobbyPage;
  - GamePage;
  - NotFoundPage;
- npm scripts:
  - dev;
  - build;
  - lint;
  - typecheck;
  - preview.

Deploy:
- docker-compose.yml с сервисами:
  - backend;
  - frontend;
  - postgres;
  - redis;
  - nginx;
- nginx reverse proxy:
  - /api/ -> backend;
  - /socket.io/ -> backend;
  - остальное -> frontend;
- healthcheck для backend, postgres, redis, nginx;
- .env.example в корне, backend и frontend.

Ограничения:
- не реализовывать бизнес-логику игры;
- не реализовывать комнаты;
- не реализовывать WebSocket-события;
- не добавлять UI-библиотеки без необходимости;
- не добавлять регистрацию;
- не добавлять автотесты;
- не перетирать существующие docs без причины.

После изменений:
- выведи список созданных/изменённых файлов;
- выведи команды установки и запуска;
- выведи команды проверки build/lint/typecheck;
- выведи что ещё не реализовано;
- если какие-то проверки не запускались, объясни почему.
```

Ожидаемый commit:

```bash
git add .
git commit -m "build: scaffold monorepo"
```

---

# Prompt 2. Prisma schema, migrations and dictionary seed

```text
Прочитай AGENTS.md, docs/03-data-model.md, docs/12-dictionary-requirements.md и backend/prisma/schema.prisma.

Задача: довести Prisma schema до рабочего состояния, подготовить миграции и seed базового русского словаря.

Нужно реализовать модели:
- Room;
- Player;
- Game;
- Card;
- Turn;
- ChatMessage;
- GameEvent;
- Dictionary;
- DictionaryWord.

Нужно реализовать enum значения по документации:
- RoomStatus;
- GameStatus;
- Team;
- PlayerRole;
- CardType;
- TurnPhase;
- ChatChannel;
- GameEventType;
- DictionaryCategory;
- DictionaryDifficulty.

Требования к данным:
- использовать UUID primary keys;
- room code уникальный;
- имя игрока уникально внутри комнаты;
- sessionToken хранить только в виде hash;
- password хранить только в виде hash;
- добавить createdAt/updatedAt где нужно;
- добавить индексы для частых запросов:
  - room.code;
  - player.roomId;
  - player.sessionTokenHash;
  - game.roomId;
  - card.gameId;
  - turn.gameId;
  - chatMessage.roomId;
  - gameEvent.gameId;
  - dictionaryWord.dictionaryId;
- добавить constraints, которые можно выразить в Prisma без усложнения.

Seed:
- создать seed-скрипт;
- добавить минимум 100 русских слов для проверки генерации поля;
- разбить слова по категориям и сложности;
- не добавлять пока полный словарь 3000–5000 слов;
- не использовать официальный словарь Codenames или защищённые материалы.

Scripts:
- prisma:generate;
- prisma:migrate;
- prisma:seed;
- prisma:studio.

Ограничения:
- не реализовывать REST API;
- не реализовывать Socket.IO;
- не менять игровые правила;
- не добавлять бизнес-логику в seed.

После изменений:
- выведи список изменённых файлов;
- выведи команды для запуска PostgreSQL/Redis;
- выведи команды prisma generate/migrate/seed;
- выведи известные ограничения Prisma schema;
- выведи что нужно проверить вручную.
```

Ожидаемые проверки:

```bash
docker compose up -d postgres redis
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
npm run build
npm run lint
npm run typecheck
```

Ожидаемый commit:

```bash
git add .
git commit -m "db: add prisma schema migrations and dictionary seed"
```

---

# Prompt 3. Rooms and sessions REST API

```text
Прочитай AGENTS.md, docs/04-rest-api.md, docs/03-data-model.md, docs/06-backend-guidelines.md и docs/01-game-rules.md.

Задача: реализовать REST API комнат и сессий игроков.

Backend endpoints:
- POST /api/rooms;
- GET /api/rooms/:code/public;
- POST /api/rooms/:code/join;
- POST /api/rooms/:code/reconnect;
- POST /api/rooms/:code/leave-lobby;
- GET /api/rooms/:code/me.

Правила:
- комната приватная по ссылке;
- пароль комнаты обязателен;
- пароль хранить только как hash;
- код комнаты 6 символов;
- host создаётся автоматически при создании комнаты;
- игрок вводит имя и цвет;
- имя игрока уникально в комнате;
- имя после входа не меняется;
- sessionToken выдаётся только при create/join;
- sessionToken хранить в БД только как hash;
- reconnect работает по roomCode + playerId + sessionToken;
- leave-lobby разрешён только до старта игры;
- стабильные error codes по docs/04-rest-api.md.

Frontend:
- реализовать API client для rooms;
- реализовать страницы:
  - CreateRoomPage;
  - JoinRoomPage;
- сохранять roomCode/playerId/sessionToken в localStorage;
- после create/join переходить в LobbyPage;
- показывать русские ошибки API;
- добавить минимальные loading/empty/error states.

Security:
- не возвращать passwordHash;
- не возвращать sessionTokenHash;
- не логировать plaintext password/sessionToken;
- не принимать игровые действия через REST на этом этапе.

Ограничения:
- не реализовывать Socket.IO lobby;
- не реализовывать старт игры;
- не реализовывать игровое поле;
- не менять Prisma schema без необходимости. Если изменение нужно, объясни причину.

После изменений:
- выведи список изменённых файлов;
- выведи curl-примеры для create/join/reconnect;
- выведи команды проверки backend/frontend;
- выведи ручной сценарий проверки через браузер.
```

Ожидаемый commit:

```bash
git add .
git commit -m "feat(rooms): add room and session api"
```

---

# Prompt 4. Socket.IO lobby

```text
Прочитай AGENTS.md, docs/05-socket-events.md, docs/04-rest-api.md, docs/06-backend-guidelines.md, docs/07-frontend-guidelines.md и docs/01-game-rules.md.

Задача: реализовать realtime lobby через Socket.IO.

Backend Socket.IO:
- handshake auth через roomCode + playerId + sessionToken;
- проверять hash sessionToken;
- подключать socket к Socket.IO room по roomCode;
- реализовать события:
  - room:join-socket;
  - room:set-ready;
  - room:change-team;
  - room:become-spymaster;
  - room:set-spymaster;
  - room:kick-player;
  - room:state;
  - error;
- presence online/offline через Redis;
- broadcast room:state после каждого изменения lobby;
- host может менять капитанов;
- host может kick игрока только в lobby;
- host может менять настройки комнаты только в lobby;
- игроки могут выбирать команду в lobby;
- игроки нажимают ready;
- зрители поддерживаются.

Frontend:
- подключить Socket.IO Client;
- реализовать socket lifecycle:
  - connect;
  - disconnect;
  - reconnect;
  - auth error;
- реализовать LobbyPage:
  - список игроков;
  - online/offline статус;
  - команды red/blue;
  - spectators;
  - выбор команды;
  - стать капитаном;
  - host controls;
  - ready toggle;
  - kick в lobby для host;
- состояние lobby хранить в Zustand;
- при ошибках показывать русские сообщения.

Validation:
- все действия валидируются на backend;
- нельзя управлять чужим игроком без host-прав;
- нельзя менять lobby после старта игры;
- нельзя назначить двух капитанов в одной команде;
- нельзя быть капитаном двух команд.

Ограничения:
- не реализовывать room:start-game;
- не реализовывать игровое поле;
- не реализовывать чат;
- не добавлять игровые ходы.

После изменений:
- выведи список изменённых файлов;
- выведи список Socket.IO events;
- выведи ручной сценарий проверки в двух вкладках;
- выведи команды build/lint/typecheck.
```

Ожидаемый commit:

```bash
git add .
git commit -m "feat(socket): add lobby realtime flow"
```

---

# Prompt 5. Game start, board generation and private/public state

```text
Прочитай AGENTS.md, docs/01-game-rules.md, docs/03-data-model.md, docs/05-socket-events.md, docs/06-backend-guidelines.md и docs/07-frontend-guidelines.md.

Задача: реализовать старт игры, генерацию поля и разные DTO состояния для капитана/обычного игрока.

Backend:
- реализовать Socket.IO event room:start-game;
- start-game доступен только host;
- игра стартует только из lobby;
- проверить перед стартом:
  - есть красная команда;
  - есть синяя команда;
  - в каждой команде есть капитан;
  - все активные игроки готовы;
  - словарь содержит минимум 25 подходящих слов;
- создать Game;
- создать Card[];
- создать первый Turn;
- случайно выбрать первую команду;
- сгенерировать поле 5×5;
- распределить карточки 9/8/7/1;
- использовать seed-слова из DictionaryWord;
- не использовать одно слово дважды в одной игре;
- записать GameEvent для старта игры.

GameStateService:
- создать сборку состояния комнаты/игры;
- обычным игрокам и зрителям не отдавать cardType закрытых карточек;
- капитанам отдавать cardType всех карточек;
- открытые карточки видны всем;
- DTO не должен содержать passwordHash/sessionTokenHash;
- DTO не должен содержать приватные поля БД.

Frontend:
- реализовать GamePage;
- реализовать поле 5×5;
- капитан видит скрытую карту;
- обычный игрок не видит типы закрытых карточек;
- показывать текущую команду;
- показывать счёт red/blue;
- показывать роли игроков;
- сделать переход из lobby в game после старта.

Критично:
- проверить через DevTools/Network, что обычному игроку не приходит cardType закрытых карточек;
- не скрывать секретную карту только CSS/React-условиями, она не должна приходить обычному игроку вообще.

Ограничения:
- не реализовывать подсказки;
- не реализовывать открытие карточек;
- не реализовывать чат;
- не менять правила распределения.

После изменений:
- выведи список изменённых файлов;
- выведи ручной сценарий проверки капитана и обычного игрока в двух вкладках;
- отдельно напиши, как проверить отсутствие утечки скрытой карты;
- выведи команды build/lint/typecheck.
```

Ожидаемый commit:

```bash
git add .
git commit -m "feat(game): add game start and board state"
```

---

# Prompt 6. Turns, hint validation and reveal logic

```text
Прочитай AGENTS.md, docs/01-game-rules.md, docs/03-data-model.md, docs/05-socket-events.md, docs/06-backend-guidelines.md и docs/13-decision-log.md.

Задача: реализовать игровые ходы, подсказки, выбор угадывающего и открытие карточек.

Backend events:
- game:select-guesser;
- game:give-hint;
- game:request-card-reveal;
- game:confirm-card-reveal;
- game:end-turn;
- game:finished;
- game:error.

Правила выбора угадывающего:
- угадывающего выбирает капитан текущей команды;
- угадывающий должен быть обычным игроком текущей команды;
- капитан не может быть угадывающим;
- если угадывающий offline, капитан может выбрать нового.

Правила подсказки:
- подсказку даёт только капитан текущей команды;
- подсказка состоит из одного слова и числа;
- число 0 запрещено;
- infinity/безлимит запрещены;
- число не должно быть больше количества закрытых карточек своей команды;
- подсказка не должна точно совпадать со словом на поле;
- сравнение выполнять без учёта регистра и trim;
- пробелы в слове-подсказке запрещены;
- строгую проверку однокоренных слов не делать.

Правила открытия карточки:
- открывает только выбранный угадывающий;
- капитан не открывает карточки;
- открывать можно только закрытую карточку;
- перед открытием frontend показывает confirmation modal;
- backend не доверяет frontend confirmation и всё равно валидирует действие;
- максимум открытий за ход = hintCount + 1;
- чёрная карта завершает игру поражением текущей команды;
- открытие всех карточек команды завершает игру победой этой команды;
- открытие карточки противника/нейтральной карточки в MVP НЕ завершает ход автоматически;
- поведение для opponent/neutral reveal должно быть вынесено в конфиг правил, чтобы позже можно было включить классическое завершение хода.

Transaction/concurrency:
- использовать транзакции для confirm-card-reveal;
- защититься от двойного клика по одной карточке;
- не допустить открытия карточки после завершения игры;
- записывать GameEvent для подсказки, выбора угадывающего, открытия карточки, завершения хода и завершения игры.

Frontend:
- UI выбора угадывающего для капитана;
- форма подсказки;
- confirmation modal: `Открыть слово «... »?`;
- disable кнопок для недоступных действий;
- показывать текущую фазу хода;
- показывать подсказку и количество оставшихся открытий;
- показывать результат открытия;
- показывать экран завершения игры.

Ограничения:
- не реализовывать чат;
- не реализовывать историю отдельной панелью, только записывать события;
- не менять правила игры без docs/13-decision-log.md.

После изменений:
- выведи список изменённых файлов;
- выведи список реализованных Socket.IO events;
- выведи сценарии ручной проверки:
  - успешная подсказка;
  - неверная подсказка;
  - выбранный угадывающий открывает карточку;
  - капитан не может открыть карточку;
  - max guesses = hintCount + 1;
  - чёрная карта завершает игру;
  - обычному игроку не приходит hidden cardType;
- выведи команды build/lint/typecheck.
```

Ожидаемый commit:

```bash
git add .
git commit -m "feat(game): add turns and reveal logic"
```

---

# Prompt 7. Chat and game history

```text
Прочитай AGENTS.md, docs/05-socket-events.md, docs/03-data-model.md, docs/04-rest-api.md, docs/06-backend-guidelines.md и docs/07-frontend-guidelines.md.

Задача: реализовать общий/командный чат и красивую историю партии.

Backend chat:
- Socket.IO event chat:send;
- Socket.IO event chat:message;
- сохранять ChatMessage в БД;
- общий чат доступен всем игрокам комнаты и зрителям;
- командный чат доступен только игрокам своей команды;
- spectator не имеет team chat;
- капитан во время игры может читать team chat, но не может писать в team chat;
- в lobby капитан может писать в team chat;
- сообщения валидировать:
  - не пустые;
  - max length;
  - trim;
  - стабильные error codes;
- не логировать приватные токены.

Backend history:
- GameEvent должен писаться для всех значимых событий:
  - room created;
  - player joined;
  - player ready changed;
  - team changed;
  - spymaster selected;
  - game started;
  - guesser selected;
  - hint given;
  - card revealed;
  - turn ended;
  - game finished;
  - chat message sent, если это предусмотрено docs;
- реализовать GET /api/games/:gameId/history;
- history endpoint требует roomCode/playerId/sessionToken или другой согласованный механизм авторизации из docs;
- возвращать человекочитаемые русские тексты событий;
- не раскрывать скрытую карту через history обычным игрокам до завершения игры;
- после завершения игры можно показать финальную карту.

Frontend:
- ChatPanel;
- GlobalChat;
- TeamChat;
- HistoryPanel;
- отдельная вкладка/панель для чата;
- отдельная вкладка для истории;
- русские тексты событий;
- loading/empty/error states.

Ограничения:
- не реализовывать voice chat;
- не добавлять модерацию;
- не добавлять админ-панель;
- не добавлять удаление истории.

После изменений:
- выведи список изменённых файлов;
- выведи сценарии ручной проверки общего и team chat;
- выведи сценарий проверки запрета капитану писать в team chat во время игры;
- выведи сценарий проверки history;
- выведи команды build/lint/typecheck.
```

Ожидаемый commit:

```bash
git add .
git commit -m "feat(chat): add chat and game history"
```

---

# Prompt 8. Reconnect, disconnect handling and host transfer

```text
Прочитай AGENTS.md, docs/05-socket-events.md, docs/06-backend-guidelines.md, docs/07-frontend-guidelines.md и docs/01-game-rules.md.

Задача: реализовать устойчивый reconnect, обработку disconnect и передачу host-прав.

Правила reconnect:
- после refresh игрок возвращается в комнату по roomCode + playerId + sessionToken;
- disconnected игрок сохраняется до конца партии;
- online/offline статус показывается всем участникам;
- отключение игрока не ломает текущую партию;
- если игрок отключился в lobby, host может удалить его;
- если игрок отключился во время игры, его место сохраняется;
- если отключился капитан до подсказки, host может назначить нового капитана;
- если отключился угадывающий во время хода, капитан может выбрать нового;
- если отключился host, через 5 минут host-права переходят следующему online-игроку.

Backend:
- хранить presence в Redis;
- обработать socket disconnect;
- обработать повторное подключение с тем же playerId/sessionToken;
- реализовать host transfer job/timer;
- host transfer должен быть устойчивым к нескольким backend-инстансам настолько, насколько это возможно в текущей архитектуре;
- при передаче host записывать GameEvent;
- broadcast room:state после изменения presence/host.

Frontend:
- reconnect после refresh;
- offline badges;
- уведомление о смене host;
- корректное восстановление LobbyPage/GamePage по текущему состоянию;
- не терять roomCode/playerId/sessionToken из localStorage;
- показывать ошибку, если sessionToken недействителен.

Ограничения:
- не реализовывать регистрацию;
- не реализовывать восстановление после полного удаления БД;
- не добавлять сложный distributed scheduler, если для MVP достаточно безопасного простого решения;
- не менять правила ходов.

После изменений:
- выведи список изменённых файлов;
- выведи сценарии ручной проверки:
  - refresh страницы;
  - закрыть вкладку и открыть заново;
  - disconnect host;
  - disconnect капитана до подсказки;
  - disconnect угадывающего во время хода;
- выведи команды build/lint/typecheck.
```

Ожидаемый commit:

```bash
git add .
git commit -m "feat(session): add reconnect and host transfer"
```

---

# Prompt 9. Mobile UI, sounds and polish

```text
Прочитай AGENTS.md, docs/07-frontend-guidelines.md, docs/01-game-rules.md и docs/11-review-checklist.md.

Задача: доработать UI для мобильных устройств и добавить минимальный polish.

Frontend UI:
- поле 5×5 должно помещаться без горизонтального скролла;
- карточки должны быть читаемыми на мобильном экране;
- отдельная вкладка/панель для чата;
- отдельная вкладка для истории;
- аккуратные empty/loading/error states;
- copy invite link;
- отображение room code;
- отображение статуса подключения socket;
- лёгкая анимация открытия карточек;
- визуальное различие открытых карточек red/blue/neutral/assassin;
- русские тексты ошибок;
- русские подписи кнопок;
- минималистичный современный UI без перегрузки.

Sounds:
- звуки включены по умолчанию;
- добавить звуки для:
  - открытия карточки;
  - начала хода;
  - победы/поражения;
  - нового сообщения;
- не добавлять отдельную страницу настроек звука;
- если браузер блокирует autoplay, корректно обработать это без ошибок.

Accessibility/minimum quality:
- кнопки должны быть достаточно крупными для мобильного;
- важные действия должны иметь disabled/loading states;
- confirmation modal должен быть удобен на мобильном;
- не использовать цвет как единственный носитель смысла, где это критично.

Ограничения:
- не добавлять UI framework без необходимости;
- не менять backend API без необходимости;
- не менять правила игры;
- не добавлять тёмную тему;
- не добавлять голосовой чат.

После изменений:
- выведи список изменённых файлов;
- выведи ручной сценарий проверки мобильного UI;
- выведи какие viewport размеры проверять;
- выведи команды build/lint/typecheck.
```

Ожидаемый commit:

```bash
git add .
git commit -m "feat(ui): polish mobile game interface"
```

---

# Prompt 10. Final review and hardening

```text
Прочитай AGENTS.md и docs/11-review-checklist.md. Также перечитай docs/01-game-rules.md, docs/03-data-model.md, docs/04-rest-api.md, docs/05-socket-events.md и docs/13-decision-log.md.

Задача: провести финальный review проекта и исправить найденные проблемы.

Проверить backend:
- все игровые действия валидируются backend;
- frontend не принимает игровых решений;
- обычные игроки не получают cardType закрытых карточек;
- капитаны получают скрытую карту только для своей роли;
- passwordHash/sessionTokenHash никогда не возвращаются клиенту;
- пароль комнаты обязателен;
- room code 6 символов;
- имена игроков уникальны в комнате;
- имя нельзя менять после входа;
- sessionToken хранится только hash;
- room:start-game доступен только host;
- game:give-hint доступен только капитану текущей команды;
- game:confirm-card-reveal доступен только выбранному угадывающему;
- капитан не может открывать карточки;
- max guesses = hintCount + 1;
- чёрная карта завершает игру поражением;
- opponent/neutral auto-end-turn вынесены в конфиг правил;
- reconnect не ломает игру;
- host transfer работает через 5 минут offline;
- Socket.IO events соответствуют docs/05-socket-events.md;
- REST API соответствует docs/04-rest-api.md;
- Prisma schema соответствует docs/03-data-model.md;
- GameEvent пишется для значимых событий;
- Redis используется для presence;
- Docker Compose поднимает проект.

Проверить frontend:
- create/join room работают;
- localStorage содержит только необходимые значения;
- lobby работает в двух вкладках;
- GamePage показывает разные состояния капитану и обычному игроку;
- confirmation modal работает;
- chat/history работают;
- мобильное поле 5×5 без горизонтального скролла;
- ошибки показываются на русском;
- loading/empty/error states есть;
- нет лишней функциональности вне MVP.

Проверить юридические/контентные ограничения:
- нет названия Codenames в UI;
- нет графики/текстов/словарей Codenames;
- нет копирования официальных материалов;
- проект использует собственное название «Секретные слова».

Проверки:
- npm install, если нужно;
- backend build/lint/typecheck;
- frontend build/lint/typecheck;
- prisma generate/migrate/seed;
- docker compose config;
- docker compose up smoke test, если возможно.

Ограничения:
- не переписывать архитектуру без необходимости;
- не добавлять новые крупные фичи;
- исправлять только найденные проблемы;
- если проблема требует большого refactor, сначала описать её и предложить отдельный follow-up prompt.

После review:
- выведи список найденных проблем;
- выведи список исправленных проблем;
- выведи список оставшихся рисков;
- выведи команды, которые были запущены;
- выведи итоговый ручной smoke-test сценарий;
- выведи рекомендацию, готов ли проект к первому деплою на VPS.
```

Ожидаемый commit:

```bash
git add .
git commit -m "fix: address final review findings"
```

---

# 10.3. Дополнительные prompts после MVP

Эти prompts не использовать до завершения Prompt 10.

## Prompt 11. VPS deployment

```text
Прочитай AGENTS.md, docs/08-deploy.md и README.md.

Задача: подготовить production deployment на VPS с доменом и HTTPS.

Нужно:
- production docker-compose override;
- nginx config для домена;
- HTTPS через Let's Encrypt/certbot или другой согласованный способ;
- production env examples;
- volumes для postgres/redis;
- healthchecks;
- restart policies;
- инструкция первого деплоя;
- инструкция обновления версии;
- инструкция просмотра логов;
- инструкция rollback.

Ограничения:
- не добавлять Kubernetes;
- не добавлять CI/CD;
- не менять backend/frontend бизнес-логику.
```

## Prompt 12. 4×4 and 6×6 boards

```text
Прочитай AGENTS.md, docs/01-game-rules.md и docs/13-decision-log.md.

Задача: добавить поддержку размеров поля 4×4 и 6×6.

Правила распределения:
- 4×4: 6/5/4/1;
- 5×5: 9/8/7/1;
- 6×6: 13/12/10/1.

Нужно:
- настройка размера поля в lobby;
- backend validation;
- board generation;
- frontend responsive grid;
- обновить документацию.

Ограничения:
- 5×5 должно остаться значением по умолчанию;
- не менять правила ходов.
```

## Prompt 13. Expanded dictionaries

```text
Прочитай AGENTS.md и docs/12-dictionary-requirements.md.

Задача: расширить встроенные русские словари до 3000–5000 слов.

Требования:
- категории:
  - общий словарь;
  - животные;
  - города/страны;
  - еда;
  - спорт;
  - кино;
  - литература;
  - история;
  - наука;
  - IT;
  - мифология;
  - бренды;
- сложности:
  - EASY;
  - MEDIUM;
  - HARD;
- не использовать официальные словари Codenames;
- не добавлять оскорбительный/18+ контент;
- добавить deduplication;
- добавить проверку минимального количества слов для выбранной категории/сложности.
```
