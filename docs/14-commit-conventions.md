# 14. Commit conventions

Все commit messages должны использовать Conventional Commits.

## Формат

```text
<type>(<scope>): <summary>
```

`scope` опционален, но желателен, если изменение относится к конкретной части проекта.

Примеры:

```text
docs: add repository preflight notes
build: scaffold monorepo
feat(rooms): add room and session api
fix(game): prevent hidden card type leak
refactor(socket): extract room state builder
chore(deps): update lockfile
```

## Types

- `feat` — новая пользовательская или backend/frontend функциональность.
- `fix` — исправление ошибки или регрессии.
- `docs` — изменения документации.
- `build` — сборка, Docker, package scripts, tooling.
- `chore` — служебные изменения без изменения поведения приложения.
- `refactor` — переработка кода без изменения поведения.
- `style` — форматирование, CSS, визуальные правки без изменения логики.
- `perf` — улучшение производительности.
- `test` — тесты, если они появятся после MVP.
- `ci` — CI/CD, если будет добавлен после MVP.

## Scopes

Рекомендуемые scopes:

- `backend`
- `frontend`
- `rooms`
- `game`
- `chat`
- `history`
- `socket`
- `db`
- `deploy`
- `docs`
- `ui`

## Правила

- Summary писать в повелительном наклонении на английском языке.
- Summary начинать со строчной буквы.
- Summary не заканчивать точкой.
- Один commit должен содержать один логический набор изменений.
- Не смешивать игровые правила, backend-логику и UI-polish в одном commit без явной причины.
- Для breaking changes использовать `!` после type/scope и описывать причину в body.

Пример breaking change:

```text
feat(api)!: change room join response shape
```
