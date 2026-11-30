export interface CategoryIconOption {
  key: string;
  label: string;
  path: string;
}

export const CATEGORY_ICONS: CategoryIconOption[] = [
  {
    key: 'heart',
    label: 'Amor',
    path: 'M12 21s-6.7-4.35-9.33-8.28C.6 9.63 2.24 5.5 6.05 5.1c2.04-.22 3.84.83 4.95 2.4 1.11-1.57 2.91-2.62 4.95-2.4 3.81.4 5.45 4.53 3.38 7.62C18.7 16.65 12 21 12 21z',
  },
  {
    key: 'school',
    label: 'Escuela',
    path: 'M12 3L2 8l10 5 10-5-10-5zm-6 7.5V16c0 1.66 2.69 3 6 3s6-1.34 6-3v-5.5',
  },
  {
    key: 'home',
    label: 'Casita',
    path: 'M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5z',
  },
  {
    key: 'cafe',
    label: 'Café',
    path: 'M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8zm12 1h2.5a2.5 2.5 0 0 1 0 5H16M3 21h16',
  },
  {
    key: 'restaurant',
    label: 'Comida',
    path: 'M6 3v8M9 3v8M7.5 11v10M16 3c2 0 3 2 3 5s-1 4-3 4v9',
  },
  {
    key: 'film',
    label: 'Cine',
    path: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm3 0v14M17 5v14M3 9h4m10 0h4M3 15h4m10 0h4',
  },
  {
    key: 'musical-notes',
    label: 'Música',
    path: 'M9 18V6l11-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zm11-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  },
  {
    key: 'airplane',
    label: 'Viaje',
    path: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
  },
  {
    key: 'car',
    label: 'Paseo',
    path: 'M5 11l2-5h10l2 5M3 11h18v6H3v-6zm3 6v2m12-2v2M7 14h.01M17 14h.01',
  },
  {
    key: 'flower',
    label: 'Flores',
    path: 'M12 12m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M12 4.5a2.5 2.5 0 0 1 2.5 2.5c0 1.38-2.5 2.5-2.5 2.5S9.5 8.38 9.5 7A2.5 2.5 0 0 1 12 4.5zm0 15a2.5 2.5 0 0 1-2.5-2.5c0-1.38 2.5-2.5 2.5-2.5s2.5 1.12 2.5 2.5a2.5 2.5 0 0 1-2.5 2.5zM4.5 12A2.5 2.5 0 0 1 7 9.5c1.38 0 2.5 2.5 2.5 2.5S8.38 14.5 7 14.5A2.5 2.5 0 0 1 4.5 12zm15 0a2.5 2.5 0 0 1-2.5 2.5c-1.38 0-2.5-2.5-2.5-2.5s1.12-2.5 2.5-2.5a2.5 2.5 0 0 1 2.5 2.5z',
  },
  {
    key: 'sparkles',
    label: 'Especial',
    path: 'M12 3l2.2 5.2L19.5 10l-5.3 1.8L12 17l-2.2-5.2L4.5 10l5.3-1.8L12 3zm6.5 13l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1 1-2.2z',
  },
  {
    key: 'gift',
    label: 'Regalo',
    path: 'M12 8v13M4 12h16v9H4zM2 8h20v4H2zM12 8c-1.5-3-5-3-5-1s3.5 1 5 1zm0 0c1.5-3 5-3 5-1s-3.5 1-5 1z',
  },
  {
    key: 'camera',
    label: 'Fotos',
    path: 'M4 7h3l2-2h6l2 2h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm8 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  },
  {
    key: 'game-controller',
    label: 'Juegos',
    path: 'M6 9h12a4 4 0 0 1 3.8 5.2l-.7 2.2A2.5 2.5 0 0 1 18.7 18c-1 0-1.9-.6-2.4-1.5L15.5 15h-7l-.8 1.5A2.7 2.7 0 0 1 5.3 18a2.5 2.5 0 0 1-2.4-1.6l-.7-2.2A4 4 0 0 1 6 9zm2 3v3m-1.5-1.5h3m6.5-.5h.01M17 14h.01',
  },
  {
    key: 'moon',
    label: 'Noche',
    path: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z',
  },
  {
    key: 'sunny',
    label: 'Día',
    path: 'M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4l1.4-1.4',
  },
];

const BY_KEY = new Map<string, string>(
  CATEGORY_ICONS.map((opt) => [opt.key, opt.path]),
);

export function categoryIconPath(name: string | null | undefined): string {
  if (!name) return CATEGORY_ICONS[0].path;
  return BY_KEY.get(name) ?? CATEGORY_ICONS[0].path;
}
