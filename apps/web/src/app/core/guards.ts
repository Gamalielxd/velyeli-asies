import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';

export const sessionGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  await auth.ready;
  if (!auth.isAuthenticated()) return router.parseUrl('/login');

  const allowed = await auth.verifyAccess();
  if (!allowed) {
    await auth.signOut();
    return router.parseUrl('/login?denied=1');
  }
  return true;
};

export const onboardingNeededGuard: CanActivateFn = async () => {
  const settings = inject(SettingsService);
  const router = inject(Router);

  try {
    await settings.ensureLoaded();
  } catch {
    // Si estamos offline y ya había caché, continuamos con los datos locales.
  }
  if (!settings.settings()?.onboarding_completed) {
    return router.parseUrl('/onboarding');
  }
  return true;
};

export const onboardingCompletedGuard: CanActivateFn = async () => {
  const settings = inject(SettingsService);
  const router = inject(Router);

  try {
    await settings.ensureLoaded();
  } catch {
    // Continúa con el estado en caché si no hay red.
  }
  if (settings.settings()?.onboarding_completed) {
    return router.parseUrl('/');
  }
  return true;
};
