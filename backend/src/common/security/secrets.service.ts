import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, pbkdf2 as pbkdf2Callback, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { AppEnv } from '../../config/env.validation';

const pbkdf2 = promisify(pbkdf2Callback);
const PASSWORD_HASH_VERSION = 'pbkdf2-sha256';
const PASSWORD_HASH_ITERATIONS = 120_000;
const PASSWORD_HASH_BYTES = 32;

@Injectable()
export class SecretsService {
  private readonly sessionSecret: string;
  private readonly passwordSecret: string;

  constructor(configService: ConfigService<AppEnv, true>) {
    this.sessionSecret = configService.get('JWT_OR_SESSION_SECRET', { infer: true });
    this.passwordSecret = configService.get('ROOM_PASSWORD_SECRET', { infer: true });
  }

  createSessionToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashSessionToken(sessionToken: string): string {
    return createHmac('sha256', this.sessionSecret).update(sessionToken).digest('base64url');
  }

  verifySessionToken(sessionToken: string, sessionTokenHash: string): boolean {
    return this.safeEqual(this.hashSessionToken(sessionToken), sessionTokenHash);
  }

  async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16).toString('base64url');
    const hash = await pbkdf2(
      this.passwordInput(password),
      salt,
      PASSWORD_HASH_ITERATIONS,
      PASSWORD_HASH_BYTES,
      'sha256'
    );

    return `${PASSWORD_HASH_VERSION}$${PASSWORD_HASH_ITERATIONS}$${salt}$${hash.toString('base64url')}`;
  }

  async verifyPassword(password: string, passwordHash: string): Promise<boolean> {
    const [version, iterationsText, salt, expectedHash] = passwordHash.split('$');
    const iterations = Number(iterationsText);

    if (
      version !== PASSWORD_HASH_VERSION ||
      !Number.isInteger(iterations) ||
      iterations < 1 ||
      !salt ||
      !expectedHash
    ) {
      return false;
    }

    const actualHash = await pbkdf2(this.passwordInput(password), salt, iterations, PASSWORD_HASH_BYTES, 'sha256');
    return this.safeEqual(actualHash.toString('base64url'), expectedHash);
  }

  private passwordInput(password: string): string {
    return `${password}:${this.passwordSecret}`;
  }

  private safeEqual(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left);
    const rightBuffer = Buffer.from(right);

    if (leftBuffer.length !== rightBuffer.length) {
      return false;
    }

    return timingSafeEqual(leftBuffer, rightBuffer);
  }
}
