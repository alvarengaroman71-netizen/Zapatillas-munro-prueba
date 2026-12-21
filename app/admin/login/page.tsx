import type { Metadata } from "next";
import { ingresar } from "../acciones";
import { Logo } from "@/components/ui/Logo";
import { Mensaje } from "@/components/admin/Mensaje";
import { integraciones } from "@/lib/env";

export const metadata: Metadata = { title: "Ingresar al panel", robots: { index: false } };

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-tinta px-4">
      <form action={ingresar} className="w-full max-w-sm space-y-4 bg-papel p-6">
        <Logo className="h-10 w-auto" />
        <h1 className="subtitulo">Panel de administración</h1>
        {!integraciones.supabase() && <p className="aviso-error">Falta configurar Supabase (ver la guía).</p>}
        <Mensaje sp={sp} />
        <div>
          <label className="etiqueta" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="username" className="campo" />
        </div>
        <div>
          <label className="etiqueta" htmlFor="password">Contraseña</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" className="campo" />
        </div>
        <button className="boton w-full">Ingresar</button>
      </form>
    </main>
  );
}
