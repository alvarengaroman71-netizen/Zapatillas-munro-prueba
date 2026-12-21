import { env } from "@/lib/env";
import { autorizadoJob } from "@/lib/jobs";
import { json } from "@/lib/respuestas";
import { clienteServicio } from "@/lib/supabase/servidor";

/** Respaldo de pg_cron: libera reservas vencidas (Parte 1, 5.4). Programada en vercel.json. */
export async function GET(req: Request) {
  if (!autorizadoJob(req, env.cronSecret)) return json({ error: "no_autorizado" }, 401);
  const { data, error } = await clienteServicio().rpc("ejecutar_liberacion_reservas");
  if (error) return json({ error: "fallo" }, 500);
  return json({ liberados: data });
}
