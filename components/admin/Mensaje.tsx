/** Muestra el resultado de la última acción (?ok= o ?error=). */
export function Mensaje({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  if (!ok && !error) return null;
  return <p role={error ? "alert" : "status"} className={error ? "aviso-error" : "aviso-ok"}>{error ?? ok}</p>;
}

export function Ayuda({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-gris">{children}</p>;
}

export function Seccion({ id, titulo, children, ayuda }: { id?: string; titulo: string; children: React.ReactNode; ayuda?: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3 border border-linea p-4">
      <h2 className="subtitulo">{titulo}</h2>
      {ayuda && <Ayuda>{ayuda}</Ayuda>}
      {children}
    </section>
  );
}

export function BotonConfirmar({ children, mensaje, className = "boton-chico" }: { children: React.ReactNode; mensaje: string; className?: string }) {
  return <button className={className} data-confirmar={mensaje}>{children}</button>;
}
