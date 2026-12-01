import { Injectable } from '@angular/core';

const PREFIX = 'velyeli_cache_v1_';

@Injectable({ providedIn: 'root' })
export class OfflineCacheService {
  private get storage(): Storage | null {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  get<T>(key: string): T | null {
    const store = this.storage;
    if (!store) return null;
    try {
      const raw = store.getItem(`${PREFIX}${key}`);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  set<T>(key: string, value: T): void {
    const store = this.storage;
    if (!store) return;
    try {
      store.setItem(`${PREFIX}${key}`, JSON.stringify(value));
    } catch {
      // Ignora si el almacenamiento está lleno o restringido.
    }
  }

  remove(key: string): void {
    const store = this.storage;
    if (!store) return;
    try {
      store.removeItem(`${PREFIX}${key}`);
    } catch {
      // Ignora errores de almacenamiento.
    }
  }

  clearAll(): void {
    const store = this.storage;
    if (!store) return;
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key?.startsWith(PREFIX)) keysToRemove.push(key);
      }
      for (const key of keysToRemove) {
        store.removeItem(key);
      }
    } catch {
      // Ignora errores de almacenamiento.
    }
  }
}
