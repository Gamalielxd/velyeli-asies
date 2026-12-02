import { Routes } from '@angular/router';
import {
  sessionGuard,
  onboardingCompletedGuard,
  onboardingNeededGuard,
} from './core/guards';
import { Shell } from './layout/shell';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login').then((m) => m.LoginPage),
  },
  {
    path: 'auth/callback',
    loadComponent: () =>
      import('./pages/auth-callback/auth-callback').then((m) => m.AuthCallbackPage),
  },
  {
    path: 'onboarding',
    canActivate: [sessionGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./pages/onboarding/onboarding').then((m) => m.OnboardingPage),
  },
  {
    path: '',
    component: Shell,
    canActivate: [sessionGuard, onboardingNeededGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/dashboard/dashboard').then((m) => m.DashboardPage),
      },
      {
        path: 'calendar',
        loadComponent: () =>
          import('./pages/calendar/calendar').then((m) => m.CalendarPage),
      },
      {
        path: 'day/:date',
        loadComponent: () =>
          import('./pages/day-detail/day-detail').then((m) => m.DayDetailPage),
      },
      {
        path: 'sessions/new',
        loadComponent: () =>
          import('./pages/session-editor/session-editor').then(
            (m) => m.SessionEditorPage,
          ),
      },
      {
        path: 'sessions/:id/edit',
        loadComponent: () =>
          import('./pages/session-editor/session-editor').then(
            (m) => m.SessionEditorPage,
          ),
      },
      {
        path: 'dates',
        loadComponent: () =>
          import('./pages/important-dates/important-dates').then(
            (m) => m.ImportantDatesPage,
          ),
      },
      {
        path: 'summaries',
        loadComponent: () =>
          import('./pages/summaries/summaries').then((m) => m.SummariesPage),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./pages/settings/settings').then((m) => m.SettingsPage),
      },
      {
        path: 'themes',
        loadComponent: () =>
          import('./pages/themes/themes').then((m) => m.ThemesPage),
      },
      {
        path: 'game',
        loadComponent: () =>
          import('./pages/game/game').then((m) => m.GamePage),
      },
      {
        path: 'drawings',
        loadComponent: () =>
          import('./pages/drawings/drawings').then((m) => m.DrawingsPage),
      },
      {
        path: 'songs',
        loadComponent: () =>
          import('./pages/songs/songs').then((m) => m.SongsPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
