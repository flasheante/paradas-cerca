# Paradas Cerca

Próximos colectivos en las paradas cerca tuyo (API pública de Mendotran / OneBusAway), con **paradas y líneas favoritas** sincronizadas por cuenta. Instalable como app (PWA).

## Desarrollo

```bash
npm install
cp .env.example .env.local   # opcional: completar con datos de Supabase
npm run dev                  # http://localhost:5173
npm run build                # typecheck + build en dist/
```

Sin `.env.local` la app funciona completa, pero los favoritos quedan solo en el dispositivo y no aparece el botón de cuenta.

## Configurar Supabase (cuentas + sincronización)

1. Crear un proyecto en https://supabase.com.
2. **SQL Editor** → pegar y ejecutar `supabase/migrations/0001_favorites.sql` (o `supabase db push` con la CLI).
3. **Authentication → URL Configuration**: poner la URL de producción en *Site URL* y agregar `http://localhost:5173` a *Redirect URLs*.
4. **Authentication → Providers**: Email viene activo (link mágico). Para "Continuar con Google", activar Google y cargar el Client ID/Secret de Google Cloud.
5. Copiar *Project URL* y *anon public key* (Project Settings → API) a `.env.local`.

La anon key es pública por diseño: la seguridad la dan las políticas RLS de la migración (cada usuario solo lee y escribe sus filas; máximo 200 favoritos por tabla).

## Arquitectura

```
src/
  api/oba.ts              cliente tipado de Mendotran (timeouts, errores)
  lib/                    utilidades puras (distancia, agrupar servicios, storage seguro) y cliente Supabase
  state/
    auth.ts               sesión (signals) + login por email / Google
    favorites.ts          favoritos local-first con cola de sincronización
    transit.ts            ubicación, paradas cercanas, caché de llegadas con refresco cada 30 s
  components/             vistas Preact (Cerca, Favoritos, mapa Leaflet, tarjeta de parada, cuenta)
supabase/migrations/      esquema + RLS
legacy/index.html         versión anterior de un solo archivo (referencia)
```

**Favoritos local-first.** Cada cambio se aplica al instante en memoria y en `localStorage`. Con sesión iniciada, además entra a una cola (outbox) que se manda a Supabase: si no hay red queda pendiente y se reintenta al reconectar o al volver a la app. Al iniciar sesión, lo guardado sin cuenta se suma a la cuenta. Al cerrar sesión se borran del dispositivo los datos de esa cuenta.

**Llegadas.** Cada vista registra las paradas que muestra (`watchStops`); un único bucle las refresca con 4 pedidos en paralelo, se pausa con la pestaña oculta y conserva los últimos datos buenos si un pedido falla.
