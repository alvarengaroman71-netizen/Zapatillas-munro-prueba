import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, exigir } from "@/lib/env";

/** Cliente con la sesión del usuario (panel). RLS y las funciones aplican los permisos. */
export async function clienteSesion(): Promise<SupabaseClient> {
  const almacen = await cookies();
  return createServerClient(exigir(env.supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL"), exigir(env.supabaseAnonKey, "NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, options);
        } catch {
          // En componentes de servidor no se pueden escribir cookies; el proxy renueva la sesión.
        }
      },
    },
  });
}

/** Cliente público sin sesión (catálogo). Solo ve lo que RLS permite a anon. */
export function clientePublico(): SupabaseClient {
  return createClient(exigir(env.supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL"), exigir(env.supabaseAnonKey, "NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Cliente con la clave de servicio. Solo en el servidor, nunca llega al navegador (8.3).
 * No escribe tablas directamente: solo llama a las funciones de servidor del catálogo 8.7.2.
 */
export function clienteServicio(): SupabaseClient {
  return createClient(exigir(env.supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL"), exigir(env.supabaseServiceRoleKey, "SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Rol = "owner" | "ventas" | "stock";

export type SesionPanel = { usuarioId: string; email: string | null; rol: Rol; nombre: string };

/** Devuelve la sesión del panel o null si no hay usuario con rol activo. */
export async function sesionPanel(): Promise<SesionPanel | null> {
  if (!env.supabaseUrl || !env.supabaseAnonKey) return null;
  const sb = await clienteSesion();
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const { data: perfil } = await sb.from("profiles").select("nombre, rol, activo").eq("id", data.user.id).maybeSingle();
  if (!perfil || !perfil.activo) return null;
  return { usuarioId: data.user.id, email: data.user.email ?? null, rol: perfil.rol as Rol, nombre: perfil.nombre };
}
