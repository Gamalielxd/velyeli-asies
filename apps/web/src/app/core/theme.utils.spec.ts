import { DEFAULT_THEME, MonthlyThemeLink, Theme } from './models';
import { getContrastTextColor, resolveActiveTheme } from './theme.utils';

const sampleThemes: Theme[] = [
  {
    ...DEFAULT_THEME,
    id: 'theme-jan',
    name: 'Enero',
    primary_color: '#5C7AEA',
    background_color: '#F8FAFC',
  },
  {
    ...DEFAULT_THEME,
    id: 'theme-dark',
    name: 'Noche de café',
    is_custom: true,
    primary_color: '#F4A261',
    background_color: '#111827',
    surface_color: '#1F2937',
  },
];

describe('theme.utils', () => {
  it('resolves manual theme when theme_mode is MANUAL', () => {
    const result = resolveActiveTheme(
      {
        id: 1,
        first_met_date: null,
        relationship_start_date: null,
        onboarding_completed: true,
        theme_mode: 'MANUAL',
        active_theme_id: 'theme-dark',
        updated_at: '',
      },
      sampleThemes,
      [],
      DEFAULT_THEME,
    );
    expect(result.id).toBe('theme-dark');
  });

  it('resolves current month theme when theme_mode is AUTO_MONTHLY', () => {
    const currentMonth = new Date().getMonth() + 1;
    const links: MonthlyThemeLink[] = [
      { month_number: currentMonth, name: 'Mes actual', theme_id: 'theme-jan', updated_at: '' },
    ];
    const result = resolveActiveTheme(
      {
        id: 1,
        first_met_date: null,
        relationship_start_date: null,
        onboarding_completed: true,
        theme_mode: 'AUTO_MONTHLY',
        active_theme_id: 'theme-dark',
        updated_at: '',
      },
      sampleThemes,
      links,
      DEFAULT_THEME,
    );
    expect(result.id).toBe('theme-jan');
  });

  it('falls back to DEFAULT_THEME when active theme was deleted', () => {
    const result = resolveActiveTheme(
      {
        id: 1,
        first_met_date: null,
        relationship_start_date: null,
        onboarding_completed: true,
        theme_mode: 'MANUAL',
        active_theme_id: 'deleted-id',
        updated_at: '',
      },
      sampleThemes,
      [],
      DEFAULT_THEME,
    );
    expect(result.id).toBe('default');
  });

  it('computes legible YIQ contrast text color for light and dark hex values', () => {
    expect(getContrastTextColor('#FFFFFF')).toBe('#111827');
    expect(getContrastTextColor('#FFF5F7')).toBe('#111827');
    expect(getContrastTextColor('#111827')).toBe('#FFFFFF');
    expect(getContrastTextColor('#1D3557')).toBe('#FFFFFF');
    expect(getContrastTextColor('invalid')).toBe('#111827');
  });
});
