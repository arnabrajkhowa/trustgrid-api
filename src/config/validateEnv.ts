import { DEV_ACCESS_SECRET_PLACEHOLDER, DEV_REFRESH_SECRET_PLACEHOLDER } from '../utils/tokens';

/**
 * Startup gate: refuses to boot in production with an unset or placeholder JWT
 * secret. src/utils/tokens.ts silently falls back to a well-known placeholder
 * string (committed to git, in .env.example) for dev/test convenience — that
 * fallback stays in place, but production must never be allowed to run on it,
 * since anyone who has read the placeholder could mint valid tokens for any
 * userId.
 *
 * Non-production environments are untouched: this is a no-op unless
 * NODE_ENV === 'production'.
 *
 * Takes an env object (defaulting to process.env) so it can be unit-tested
 * directly without mutating global process.env or spawning a subprocess.
 */
export function validateProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') {
    return;
  }

  const insecure: string[] = [];

  if (!env.JWT_ACCESS_SECRET || env.JWT_ACCESS_SECRET === DEV_ACCESS_SECRET_PLACEHOLDER) {
    insecure.push('JWT_ACCESS_SECRET');
  }
  if (!env.JWT_REFRESH_SECRET || env.JWT_REFRESH_SECRET === DEV_REFRESH_SECRET_PLACEHOLDER) {
    insecure.push('JWT_REFRESH_SECRET');
  }

  if (insecure.length > 0) {
    throw new Error(
      `Refusing to start: NODE_ENV=production but the following secret(s) are unset or ` +
        `still the committed dev placeholder: ${insecure.join(', ')}. Set real, unique ` +
        `values for these environment variables before deploying.`,
    );
  }
}
