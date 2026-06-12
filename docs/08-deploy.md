# 08. Deploy

## Target

Первый деплой:

- VPS;
- домен уже есть;
- HTTPS обязателен;
- Docker Compose;
- nginx reverse proxy.

## Services

```text
nginx
frontend
backend
postgres
redis
```

## Ports

External:

- 80 → nginx HTTP redirect to HTTPS
- 443 → nginx HTTPS

Internal:

- frontend: 80
- backend: 3000
- postgres: 5432
- redis: 6379

PostgreSQL и Redis не публиковать наружу в production.

## Environment

Root `.env` должен содержать:

```env
COMPOSE_PROJECT_NAME=secret_words
DOMAIN=example.com

POSTGRES_DB=secret_words
POSTGRES_USER=secret_words
POSTGRES_PASSWORD=change-me

DATABASE_URL=postgresql://secret_words:change-me@postgres:5432/secret_words

REDIS_URL=redis://redis:6379

BACKEND_PORT=3000
FRONTEND_PUBLIC_API_URL=https://example.com/api
FRONTEND_PUBLIC_SOCKET_URL=https://example.com

JWT_OR_SESSION_SECRET=change-me
ROOM_PASSWORD_SECRET=change-me
NODE_ENV=production
```

## Healthcheck

Нужны healthcheck:

- backend: `/api/health/ready`;
- frontend: HTTP 200 `/`;
- postgres: `pg_isready`;
- redis: `redis-cli ping`;
- nginx: HTTP 200.

## HTTPS

Для production использовать:

- nginx;
- Let's Encrypt/certbot или внешний reverse proxy с сертификатами.

## Logs

Docker logs должны быть полезны:

```bash
docker compose logs -f backend
docker compose logs -f nginx
docker compose logs -f postgres
docker compose logs -f redis
```

## Backup

В MVP backup-скрипты PostgreSQL не нужны по пользовательскому решению.

Но структуру volume нужно не потерять:

```yaml
volumes:
  postgres_data:
  redis_data:
```
