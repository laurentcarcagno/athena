import { readFileSync } from 'node:fs';

/** Environnement de l'API démarrée pour les parcours réels (v1 et v2) : base jetable `athena_e2e`, Keycloak et MinIO de développement. */
export const ISSUER = 'http://localhost:8080/realms/athena';

/** Lit une variable de `deploy/dev/.env` (fichier non versionné, secrets factices) ; appelé seulement quand l'API est démarrée. */
function fromDev(name: string): string {
  const devEnv = readFileSync('../deploy/dev/.env', 'utf8');
  return new RegExp(`^${name}=(.+)$`, 'm').exec(devEnv)![1]!.trim();
}

/**
 * Construit l'environnement à l'appel, pas à l'import : le mode `stub` de la v2 (CI) importe ce module sans que `deploy/dev/.env`
 * existe, et ne doit pas le lire.
 */
export function apiEnv(): Record<string, string> {
  // Origine du BFF : celle de la v2 en test. 3000 par défaut ; `E2E_V2_PORT` la change quand ce port est tenu par un autre programme
  // (Keycloak ne redirige pas vers cette origine pendant la connexion : le rappel est celui de l'API, sur 3001).
  const web = `http://localhost:${process.env['E2E_V2_PORT'] ?? '3000'}`;
  return {
    PORT: '3001', HOST: '127.0.0.1',
    DATABASE_URL: 'postgres://e2e_app:e2e-only@127.0.0.1:5432/athena_e2e',
    KEYCLOAK_ISSUER: ISSUER,
    KEYCLOAK_WEB_CLIENT_SECRET: 'dev-only-athena-web-secret',
    SESSION_SECRET: 'e2e-only-session-secret-0123456789abcdef',
    COOKIE_SECURE: 'false', PUBLIC_URL: 'http://localhost:3001', WEB_ORIGIN: web,
    CORS_ORIGIN: web, RATE_LIMIT_SENSITIVE_PER_MINUTE: '600', RATE_LIMIT_API_PER_MINUTE: '6000',
    S3_ENDPOINT: 'http://127.0.0.1:9000', S3_ACCESS_KEY: fromDev('MINIO_ROOT_USER'), S3_SECRET_KEY: fromDev('MINIO_ROOT_PASSWORD'), S3_BUCKET: 'athena-e2e',
  };
}
