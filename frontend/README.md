# Frontend

Frontend для игры `Секретные слова`.

Стек:

- React
- TypeScript
- Vite
- Zustand
- Socket.IO Client

Перед реализацией читать:

- `../AGENTS.md`
- `../docs/01-game-rules.md`
- `../docs/05-socket-events.md`
- `../docs/07-frontend-guidelines.md`

## Требуемые scripts

После создания React/Vite проекта должны быть scripts:

```json
{
  "dev": "vite",
  "build": "tsc -b && vite build",
  "lint": "eslint .",
  "typecheck": "tsc --noEmit"
}
```
