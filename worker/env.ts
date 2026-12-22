export interface MakeItPlzEnv {
  DB: D1Database;
  ENVIRONMENT?: string;
  IP_HASH_SALT?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_HOSTNAME?: string;
  ADMIN_DEV_BYPASS?: string;
  ADMIN_TOKEN?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
}
