type RawEnv = Record<string, string | undefined>;

export interface AppEnv {
  BACKEND_PORT: number;
  DATABASE_URL: string;
  REDIS_URL: string;
  JWT_OR_SESSION_SECRET: string;
  ROOM_PASSWORD_SECRET: string;
  NODE_ENV: string;
}

const requiredStringKeys = [
  'DATABASE_URL',
  'REDIS_URL',
  'JWT_OR_SESSION_SECRET',
  'ROOM_PASSWORD_SECRET'
] as const;

export function validateEnv(config: RawEnv): AppEnv {
  const missing = requiredStringKeys.filter((key) => !config[key]);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const port = Number(config.BACKEND_PORT ?? 3000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('BACKEND_PORT must be an integer between 1 and 65535');
  }

  return {
    BACKEND_PORT: port,
    DATABASE_URL: config.DATABASE_URL as string,
    REDIS_URL: config.REDIS_URL as string,
    JWT_OR_SESSION_SECRET: config.JWT_OR_SESSION_SECRET as string,
    ROOM_PASSWORD_SECRET: config.ROOM_PASSWORD_SECRET as string,
    NODE_ENV: config.NODE_ENV ?? 'development'
  };
}
