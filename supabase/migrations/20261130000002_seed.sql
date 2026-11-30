-- ============================================================================
-- Velyeli — Datos semilla
-- IMPORTANTE: reemplaza los dos correos de ejemplo por los reales antes de
-- desplegar, o actualízalos después desde el SQL Editor:
--   update public.allowed_users set email = 'real@gmail.com' where id = ...
-- ============================================================================

-- --- Pareja autorizada (lista blanca) --------------------------------------
insert into public.allowed_users (email, display_name) values
  ('correo_1@ejemplo.com', 'Gama'),
  ('correo_2@ejemplo.com', 'Vely');

-- --- Categorías iniciales ---------------------------------------------------
insert into public.categories (name, color_hex, icon_name, sort_order, is_default) values
  ('Cita', '#FF5C8A', 'heart', 1, true),
  ('Escuela', '#4D96FF', 'school', 2, false),
  ('Día en casita', '#6BCB77', 'home', 3, false);

-- --- Catálogo de 12 paletas base -------------------------------------------
insert into public.themes (
  id, name, is_custom,
  primary_color, secondary_color, accent_color, background_color, surface_color
) values
  ('10000000-0000-4000-8000-000000000001', 'Enero', false, '#5C7AEA', '#3D56B2', '#A2B5BB', '#F8FAFC', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000002', 'Febrero', false, '#E63946', '#FFB3C1', '#FF758F', '#FFF5F7', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000003', 'Marzo', false, '#52B788', '#95D5B2', '#40916C', '#F4FBF7', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000004', 'Abril', false, '#9B5DE5', '#F15BB5', '#00BBF9', '#FAF7FF', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000005', 'Mayo', false, '#F4A261', '#E9C46A', '#E76F51', '#FFFBF5', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000006', 'Junio', false, '#2A9D8F', '#8AB17D', '#E9C46A', '#F4FAFA', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000007', 'Julio', false, '#0096C7', '#48CAE4', '#90E0EF', '#F2FAFD', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000008', 'Agosto', false, '#FB8500', '#FFB703', '#8ECAE6', '#FFF9F0', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000009', 'Septiembre', false, '#606C38', '#DDA15E', '#BC6C25', '#FAF9F5', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000010', 'Octubre', false, '#D97706', '#92400E', '#F59E0B', '#FFFBEB', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000011', 'Noviembre', false, '#7F5539', '#B08968', '#DDA15E', '#FAF6F2', '#FFFFFF'),
  ('10000000-0000-4000-8000-000000000012', 'Diciembre', false, '#1D3557', '#E63946', '#A8DADC', '#F5F8FC', '#FFFFFF');

-- --- Meses enlazados a su paleta base --------------------------------------
insert into public.monthly_themes (month_number, name, theme_id) values
  (1,  'Enero',      '10000000-0000-4000-8000-000000000001'),
  (2,  'Febrero',    '10000000-0000-4000-8000-000000000002'),
  (3,  'Marzo',      '10000000-0000-4000-8000-000000000003'),
  (4,  'Abril',      '10000000-0000-4000-8000-000000000004'),
  (5,  'Mayo',       '10000000-0000-4000-8000-000000000005'),
  (6,  'Junio',      '10000000-0000-4000-8000-000000000006'),
  (7,  'Julio',      '10000000-0000-4000-8000-000000000007'),
  (8,  'Agosto',     '10000000-0000-4000-8000-000000000008'),
  (9,  'Septiembre', '10000000-0000-4000-8000-000000000009'),
  (10, 'Octubre',    '10000000-0000-4000-8000-000000000010'),
  (11, 'Noviembre',  '10000000-0000-4000-8000-000000000011'),
  (12, 'Diciembre',  '10000000-0000-4000-8000-000000000012');

-- --- Configuración inicial --------------------------------------------------
insert into public.app_settings (id, onboarding_completed, theme_mode, active_theme_id)
values (1, false, 'AUTO_MONTHLY', null);
