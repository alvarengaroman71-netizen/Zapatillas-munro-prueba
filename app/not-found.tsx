import Link from "next/link";

export default function NoEncontrado() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-20 text-center">
      <h1 className="titulo">No encontramos esta página</h1>
      <Link href="/" className="boton">Volver al inicio</Link>
    </main>
  );
}
