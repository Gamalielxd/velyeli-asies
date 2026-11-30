import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

export type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface CategoryIconOption {
  key: string;
  label: string;
  ionicon: IoniconName;
}

export const CATEGORY_ICONS: CategoryIconOption[] = [
  { key: 'heart', label: 'Amor', ionicon: 'heart' },
  { key: 'school', label: 'Escuela', ionicon: 'school' },
  { key: 'home', label: 'Casita', ionicon: 'home' },
  { key: 'cafe', label: 'Café', ionicon: 'cafe' },
  { key: 'restaurant', label: 'Comida', ionicon: 'restaurant' },
  { key: 'film', label: 'Cine', ionicon: 'film' },
  { key: 'musical-notes', label: 'Música', ionicon: 'musical-notes' },
  { key: 'airplane', label: 'Viaje', ionicon: 'airplane' },
  { key: 'car', label: 'Paseo', ionicon: 'car-sport' },
  { key: 'flower', label: 'Flores', ionicon: 'flower' },
  { key: 'sparkles', label: 'Especial', ionicon: 'sparkles' },
  { key: 'gift', label: 'Regalo', ionicon: 'gift' },
  { key: 'camera', label: 'Fotos', ionicon: 'camera' },
  { key: 'game-controller', label: 'Juegos', ionicon: 'game-controller' },
  { key: 'moon', label: 'Noche', ionicon: 'moon' },
  { key: 'sunny', label: 'Día', ionicon: 'sunny' },
];

const BY_KEY = new Map<string, IoniconName>(
  CATEGORY_ICONS.map((opt) => [opt.key, opt.ionicon]),
);

export function resolveCategoryIcon(name: string | null | undefined): IoniconName {
  if (!name) return 'heart';
  return BY_KEY.get(name) ?? 'heart';
}
