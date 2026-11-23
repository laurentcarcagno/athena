import { readFileSync } from 'node:fs';

const devEnv = readFileSync('../deploy/dev/.env', 'utf8');
const fromDev = (name: string): string => new RegExp(`^${name}=(.+)$`, 'm').exec(devEnv)![1]!.trim();

/** Environnement de l'API démarrée pour les parcours réels (v1 et v2) : base jetable `athena_e2e`, Keycloak et MinIO de développement. */
export const ISSUER = 'http://localhost:8080/realms/athena';
export const API_ENV = {
  PORT: '3001', HOST: '127.0.0.1',
  DATABASE_URL: 'postgres://e2e_app:e2e-only@127.0.0.1:5432/athena_e2e',
  KEYCLOAK_ISSUER: ISSUER,
  KEYCLOAK_WEB_CLIENT_SECRET: 'dev-only-athena-web-secret',
  SESSION_SECRET: 'e2e-only-session-secret-0123456789abcdef',
  COOKIE_SECURE: 'false', PUBLIC_URL: 'http://localhost:3001', WEB_ORIGIN: 'http://localhost:3000',
  CORS_ORIGIN: 'http://localhost:3000', RATE_LIMIT_SENSITIVE_PER_MINUTE: '600', RATE_LIMIT_API_PER_MINUTE: '6000',
  S3_ENDPOINT: 'http://127.0.0.1:9000', S3_ACCESS_KEY: fromDev('MINIO_ROOT_USER'), S3_SECRET_KEY: fromDev('MINIO_ROOT_PASSWORD'), S3_BUCKET: 'athena-e2e',
};
