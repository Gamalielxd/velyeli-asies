# Extra: Sistema de Temas Libres y Personalizados

Documento complementario a `diario_pareja_especificacion.md` y `supabase_schema.md`. Describe cómo desacoplar las paletas de colores de los meses del año para que puedan crear, guardar y activar cualquier combinación de colores libremente (además de mantener el modo automático mensual o asignar sus paletas propias a cualquier mes).

---

## 1. Concepto General

En lugar de limitar los colores a las 12 filas de `monthly_themes`, el diseño separa **qué paletas existen** de **cómo se elige la paleta activa**:

1. **`themes` (Catálogo de paletas):** Almacena tanto los 12 temas base como cualquier paleta personalizada que creen ustedes con el selector de color (con nombre propio, por ejemplo *"Noche de café"* o *"Rosa pastel"*).
2. **`monthly_themes` (Meses 1 al 12):** Apunta cada mes del año a un `theme_id` de la tabla `themes`. Así, incluso pueden asignar una paleta personalizada a un mes específico.
3. **`app_settings` (Modo activo):** Controla si la app usa el tema del mes actual (`AUTO_MONTHLY`) o ignora el calendario para aplicar cualquier tema elegido a mano (`MANUAL` mediante `active_theme_id`).

---

## 2. Migración SQL para Supabase (Compatible con `supabase_schema.md`)

Este script está diseñado para ejecutarse en el **SQL Editor** de Supabase **después** de haber corrido `supabase_schema.md`. Migra automáticamente tus 12 paletas iniciales hacia la nueva tabla `themes` sin perder datos ni romper las políticas RLS existentes.

```sql
-- ============================================================================
-- 1. CREAR CATÁLOGO DE TEMAS (PREDEFINIDOS Y PERSONALIZADOS)
-- ============================================================================
create table if not exists public.themes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_custom boolean not null default true,
  primary_color text not null check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text not null check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color text not null check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  background_color text not null check (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  surface_color text not null check (surface_color ~ '^#[0-9A-Fa-f]{6}$'),
  background_drive_file_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

drop trigger if exists trg_themes_updated_at on public.themes;
create trigger trg_themes_updated_at
before update on public.themes
for each row execute function public.set_updated_at();

-- ============================================================================
-- 2. SEGURIDAD RLS (MISMA LISTA BLANCA DE 2 CORREOS)
-- ============================================================================
alter table public.themes enable row level security;

drop policy if exists "Solo pareja gestiona themes" on public.themes;
create policy "Solo pareja gestiona themes"
  on public.themes for all
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

-- ============================================================================
-- 3. ENLAZAR monthly_themes Y app_settings CON EL NUEVO CATÁLOGO
-- ============================================================================
alter table public.monthly_themes
  add column if not exists theme_id uuid references public.themes(id) on delete set null;

alter table public.app_settings
  add column if not exists active_theme_id uuid references public.themes(id) on delete set null;

-- ============================================================================
-- 4. MIGRAR AUTOMÁTICAMENTE LOS 12 TEMAS BASE HACIA public.themes
-- ============================================================================
do $$
declare
  r record;
  new_theme_id uuid;
begin
  for r in
    select * from public.monthly_themes
    where theme_id is null
    order by month_number
  loop
    insert into public.themes (
      name,
      is_custom,
      primary_color,
      secondary_color,
      accent_color,
      background_color,
      surface_color,
      background_drive_file_id
    ) values (
      r.name,
      false,
      r.primary_color,
      r.secondary_color,
      r.accent_color,
      r.background_color,
      r.surface_color,
      r.background_drive_file_id
    )
    returning id into new_theme_id;

    update public.monthly_themes
    set theme_id = new_theme_id
    where month_number = r.month_number;
  end loop;
end $$;
```

---

## 3. Ajuste en el Espejo Local Offline (SQLite en React Native)

Para que tu Android conserve y sincronice los temas personalizados incluso sin conexión:

* Agrega la tabla local `themes` con las mismas columnas de PostgreSQL más `sync_status TEXT NOT NULL DEFAULT 'SYNCED'`.
* Agrega la columna `theme_id TEXT` en la tabla local `monthly_themes`.
* Agrega la columna `active_theme_id TEXT` en la tabla local `app_settings`.
* Al crear un tema personalizado sin internet, genera su `id` con `UUID v4`, guárdalo en SQLite con `sync_status = 'PENDING_SYNC'` y aplícalo de inmediato; el sincronizador en segundo plano lo subirá a Supabase al recuperar red.

---

## 4. Lógica Compartida de Resolución y Contraste Automático

Usa estas dos utilidades idénticas en TypeScript (tanto en Angular como en React Native) para decidir qué paleta pintar y garantizar que el texto siempre sea legible sobre cualquier color que elijan.

```typescript
export interface ThemePalette {
  id: string;
  name: string;
  is_custom: boolean;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  background_drive_file_id?: string | null;
}

export interface ThemeSettings {
  theme_mode: "AUTO_MONTHLY" | "MANUAL";
  active_theme_id: string | null;
}

export interface MonthlyThemeLink {
  month_number: number; // 1..12
  theme_id: string | null;
}

/**
 * Resuelve qué paleta debe mostrarse actualmente.
 */
export function resolveActiveTheme(
  settings: ThemeSettings,
  themes: ThemePalette[],
  monthlyLinks: MonthlyThemeLink[],
  fallbackTheme: ThemePalette,
): ThemePalette {
  const byId = new Map(themes.map((t) => [t.id, t]));

  if (settings.theme_mode === "MANUAL" && settings.active_theme_id) {
    const manual = byId.get(settings.active_theme_id);
    if (manual) return manual;
  }

  const currentMonth = new Date().getMonth() + 1;
  const link = monthlyLinks.find((m) => m.month_number === currentMonth);
  if (link?.theme_id) {
    const monthly = byId.get(link.theme_id);
    if (monthly) return monthly;
  }

  return fallbackTheme;
}

/**
 * Calcula si el texto sobre un color HEX debe ser oscuro o blanco (fórmula YIQ)
 * para evitar texto ilegible cuando se eligen colores claros u oscuros.
 */
export function getContrastTextColor(hexColor: string): "#111827" | "#FFFFFF" {
  const clean = hexColor.replace("#", "");
  if (clean.length !== 6) return "#111827";

  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);

  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 150 ? "#111827" : "#FFFFFF";
}
```

---

## 5. Implementación en Angular (PWA en Vercel)

En Angular, el enfoque más rápido y limpio es inyectar **Variables CSS** en `:root` y actualizar la metaetiqueta `theme-color` para que la barra superior de Safari en iPhone adopte el color elegido.

### 5.1 Variables base en `styles.css`

```css
:root {
  --color-primary: #FF5C8A;
  --color-on-primary: #FFFFFF;
  --color-secondary: #FFB3C1;
  --color-accent: #FF758F;
  --color-bg: #FFF5F7;
  --color-on-bg: #111827;
  --color-surface: #FFFFFF;
  --color-on-surface: #111827;
}

body {
  background-color: var(--color-bg);
  color: var(--color-on-bg);
}

.card {
  background-color: var(--color-surface);
  color: var(--color-on-surface);
}

.btn-primary {
  background-color: var(--color-primary);
  color: var(--color-on-primary);
}
```

### 5.2 Servicio `ThemeService` en Angular

```typescript
import { Injectable } from "@angular/core";
import { getContrastTextColor, ThemePalette } from "./theme.utils";

@Injectable({ providedIn: "root" })
export class ThemeService {
  applyTheme(theme: ThemePalette): void {
    const root = document.documentElement;

    root.style.setProperty("--color-primary", theme.primary_color);
    root.style.setProperty(
      "--color-on-primary",
      getContrastTextColor(theme.primary_color),
    );
    root.style.setProperty("--color-secondary", theme.secondary_color);
    root.style.setProperty("--color-accent", theme.accent_color);
    root.style.setProperty("--color-bg", theme.background_color);
    root.style.setProperty(
      "--color-on-bg",
      getContrastTextColor(theme.background_color),
    );
    root.style.setProperty("--color-surface", theme.surface_color);
    root.style.setProperty(
      "--color-on-surface",
      getContrastTextColor(theme.surface_color),
    );

    // Sincroniza el color de la barra superior en Safari iOS (PWA)
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = theme.background_color;
  }
}
```

* **Selector de color en iOS/Web:** Usa `<input type="color">` nativo de HTML. En Safari iOS abre directamente el selector nativo de rueda y espectro de Apple sin librerías externas.

---

## 6. Implementación en React Native (Android)

En React Native, expón la paleta resuelta mediante un `ThemeContext` y actualiza la barra de estado del sistema (`StatusBar`) para que combine con el fondo elegido.

```tsx
import React, { createContext, useContext, useMemo } from "react";
import { StatusBar } from "react-native";
import { getContrastTextColor, ThemePalette } from "./theme.utils";

export interface ResolvedTheme extends ThemePalette {
  onPrimary: string;
  onBackground: string;
  onSurface: string;
  isDarkBackground: boolean;
}

const ThemeContext = createContext<ResolvedTheme | null>(null);

export function ThemeProvider({
  palette,
  children,
}: {
  palette: ThemePalette;
  children: React.ReactNode;
}) {
  const value = useMemo<ResolvedTheme>(() => {
    const onBackground = getContrastTextColor(palette.background_color);
    return {
      ...palette,
      onPrimary: getContrastTextColor(palette.primary_color),
      onBackground,
      onSurface: getContrastTextColor(palette.surface_color),
      isDarkBackground: onBackground === "#FFFFFF",
    };
  }, [palette]);

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar
        backgroundColor={value.background_color}
        barStyle={value.isDarkBackground ? "light-content" : "dark-content"}
      />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ResolvedTheme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme debe usarse dentro de ThemeProvider");
  return ctx;
}
```

* **Selector de color en Android:** Puedes integrar `reanimated-color-picker` acompañado de un campo de texto para pegar códigos HEX exactos (ej. `#FF5C8A`).

---

## 7. Recomendaciones de Diseño (UX) para el Editor de Temas

* **Limita el editor principal a 4 colores clave:**
  1. **Principal** (`primary_color`): Botón del cronómetro, pestaña activa e íconos destacados.
  2. **Secundario / Acento** (`secondary_color` / `accent_color`): Etiquetas, insignias y detalles visuales.
  3. **Fondo de pantalla** (`background_color`): Fondo general de las vistas (soporta tanto tonos claros como modo oscuro).
  4. **Tarjetas** (`surface_color`): Superficie de los bloques del calendario, resumen y sesiones.
* **Vista previa en vivo:** Muestra una mini-tarjeta de ejemplo arriba de los selectores (con botón, texto y un par de *dots*) que cambie en tiempo real antes de presionar **Guardar**.
* **Acciones rápidas en pantalla de Ajustes:**
  * Interruptor principal: **Automático por mes** vs. **Tema fijo personalizado**.
  * Botón **Crear mi propio tema** (guarda en `themes` con `is_custom = true`).
  * Opción opcional **Asignar a un mes** para reutilizar cualquier tema creado por ustedes en el calendario mensual automático.