# Backend

Backend для игры `Секретные слова`.

Стек:

- Node.js 22 LTS
- TypeScript
- NestJS
- Socket.IO
- Prisma
- PostgreSQL
- Redis

Перед реализацией читать:

- `../AGENTS.md`
- `../docs/02-architecture.md`
- `../docs/03-data-model.md`
- `../docs/04-rest-api.md`
- `../docs/05-socket-events.md`
- `../docs/06-backend-guidelines.md`

## Требуемые scripts

После создания NestJS проекта должны быть scripts:

```json
{
  "dev": "nest start --watch",
  "build": "nest build",
  "lint": "eslint .",
  "typecheck": "tsc --noEmit",
  "prisma:generate": "prisma generate",
  "prisma:migrate": "prisma migrate dev",
  "prisma:seed": "tsx prisma/seed.ts"
}
```
