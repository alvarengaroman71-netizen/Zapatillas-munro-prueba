# ADR 001: funciones privilegiadas con un rol propio y `privado.uid()`

**Contexto.** En Supabase el usuario `postgres` no es superusuario y tiene BYPASSRLS. Si las funciones `SECURITY DEFINER` fueran suyas, saltearían RLS sin control fino.
**Decisión.** Las funciones privilegiadas son propiedad de `zm_privilegiado` (NOLOGIN, sin BYPASSRLS) con políticas propias por tabla, `search_path=''` y EXECUTE otorgado solo a quien corresponde. Para identificar al usuario se usa `privado.uid()`, que lee `request.jwt.claim(s)` igual que `auth.uid()`, evitando pedir permisos con opción de otorgamiento sobre `auth`.
**Consecuencias.** Hay que verificar en un Supabase real que `postgres` puede asignar la propiedad (PENDIENTES B.1–B.2).
