import "server-only";

/**
 * Variables de entorno del servidor. Ninguna credencial lleva el prefijo NEXT_PUBLIC_ (Parte 1, 8.3).
 * Si falta una integración, la tienda sigue funcionando y esa parte queda marcada como pendiente.
 */
function leer(nombre: string): string | undefined {
  const v = process.env[nombre];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const env = {
  supabaseUrl: leer("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: leer("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceRoleKey: leer("SUPABASE_SERVICE_ROLE_KEY"),
  siteUrl: (leer("NEXT_PUBLIC_SITE_URL") ?? "http://localhost:3000").replace(/\/$/, ""),
  mpAccessToken: leer("MP_ACCESS_TOKEN"),
  mpWebhookSecret: leer("MP_WEBHOOK_SECRET"),
  cronSecret: leer("CRON_SECRET"),
};

export const integraciones = {
  supabase: () => Boolean(env.supabaseUrl && env.supabaseAnonKey),
  supabaseServidor: () => Boolean(env.supabaseUrl && env.supabaseServiceRoleKey),
  mercadoPago: () => Boolean(env.mpAccessToken && env.mpWebhookSecret),
  jobs: () => Boolean(env.cronSecret),
};

export function exigir(valor: string | undefined, nombre: string): string {
  if (!valor) throw new Error(`Falta configurar ${nombre} (ver .env.example)`);
  return valor;
}
