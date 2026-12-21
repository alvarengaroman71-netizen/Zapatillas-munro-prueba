import Link from "next/link";
import { redirect } from "next/navigation";
import { sesionPanel } from "@/lib/supabase/servidor";
import { salir } from "../acciones";
import { Logo } from "@/components/ui/Logo";
import { ConfirmarEnvios } from "@/components/admin/ConfirmarEnvios";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

const MENU = [
  { href: "/admin", texto: "Inicio", roles: ["owner", "ventas", "stock"] },
  { href: "/admin/productos", texto: "Productos", roles: ["owner", "ventas", "stock"] },
  { href: "/admin/pedidos", texto: "Pedidos", roles: ["owner", "ventas", "stock"] },
  { href: "/admin/reservas", texto: "Reservas", roles: ["owner", "ventas", "stock"] },
  { href: "/admin/pagos", texto: "Pagos para revisar", roles: ["owner"] },
  { href: "/admin/usuarios", texto: "Usuarios", roles: ["owner"] },
  { href: "/admin/auditoria", texto: "Auditoría", roles: ["owner"] },
  { href: "/admin/configuracion", texto: "Configuración", roles: ["owner"] },
];

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const s = await sesionPanel();
  if (!s) redirect("/admin/login");
  return (
    <div className="min-h-dvh bg-humo">
      <ConfirmarEnvios />
      <header className="bg-tinta text-papel">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2"><Logo className="h-7 w-auto text-papel" /><span className="text-sm font-bold uppercase">Panel</span></Link>
          <div className="flex items-center gap-3 text-sm">
            <span>{s.nombre} · {s.rol}</span>
            <Link href="/" className="underline" target="_blank">Ver tienda</Link>
            <form action={salir}><button className="underline">Salir</button></form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2" aria-label="Panel">
          {MENU.filter((m) => m.roles.includes(s.rol)).map((m) => (
            <Link key={m.href} href={m.href} className="whitespace-nowrap px-3 py-1.5 text-sm font-semibold hover:bg-papel hover:text-tinta">{m.texto}</Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}
