import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';
import { OfflineCacheService } from './offline-cache.service';
import { environment } from '../../environments/environment';
import { MediaItem } from './models';

@Injectable({ providedIn: 'root' })
export class MediaService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  private readonly settings = inject(SettingsService);
  private readonly cache = inject(OfflineCacheService);

  async loadForSession(sessionId: string): Promise<MediaItem[]> {
    const cacheKey = `media_session_${sessionId}`;
    try {
      const { data, error } = await this.supabase
        .from('media_items')
        .select('*')
        .eq('session_id', sessionId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (error) throw error;
      const list = (data ?? []) as MediaItem[];
      this.cache.set(cacheKey, list);
      return list;
    } catch (err) {
      const cached = this.cache.get<MediaItem[]>(cacheKey);
      if (cached) return cached;
      throw err;
    }
  }

  async loadFirstImagesBySessionIds(
    sessionIds: string[],
  ): Promise<Record<string, string>> {
    if (!sessionIds.length) return {};
    const token = (await this.auth.accessToken()) ?? '';
    const cacheKey = `media_covers_${sessionIds.slice().sort().join('_').slice(0, 120)}`;

    const buildUrl = (fileId: string) =>
      `${environment.supabaseUrl}/functions/v1/drive-media?fileId=${encodeURIComponent(
        fileId,
      )}&token=${encodeURIComponent(token)}`;

    try {
      const { data, error } = await this.supabase
        .from('media_items')
        .select('session_id, drive_file_id, media_type')
        .in('session_id', sessionIds)
        .eq('media_type', 'IMAGE')
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const bySession: Record<string, string> = {};
      for (const row of (data ?? []) as Array<{
        session_id: string;
        drive_file_id: string;
      }>) {
        if (!bySession[row.session_id] && row.drive_file_id) {
          bySession[row.session_id] = row.drive_file_id;
        }
      }
      this.cache.set(cacheKey, bySession);

      const urls: Record<string, string> = {};
      for (const [sid, fileId] of Object.entries(bySession)) {
        urls[sid] = buildUrl(fileId);
      }
      return urls;
    } catch {
      const cached = this.cache.get<Record<string, string>>(cacheKey);
      if (!cached) return {};
      const urls: Record<string, string> = {};
      for (const [sid, fileId] of Object.entries(cached)) {
        urls[sid] = buildUrl(fileId);
      }
      return urls;
    }
  }

  async upload(sessionId: string, file: File): Promise<MediaItem> {
    const { data, error } = await this.supabase.functions.invoke(
      'drive-upload-url',
      {
        body: {
          fileName: `${Date.now()}-${file.name}`,
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
        },
      },
    );

    if (error) throw error;
    const uploadUrl = (data as { uploadUrl?: string } | null)?.uploadUrl;
    if (!uploadUrl) throw new Error('No se pudo obtener la URL de subida');

    const uploadRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });

    if (!uploadRes.ok) {
      throw new Error('Falló la subida del archivo a Google Drive');
    }

    const uploaded = (await uploadRes.json()) as { id?: string };
    if (!uploaded.id) throw new Error('Google Drive no devolvió el file id');

    const { data: item, error: insertError } = await this.supabase
      .from('media_items')
      .insert({
        session_id: sessionId,
        drive_file_id: uploaded.id,
        media_type: file.type.startsWith('video/') ? 'VIDEO' : 'IMAGE',
        mime_type: file.type || 'application/octet-stream',
        file_size_bytes: file.size,
        uploaded_by: this.settings.currentUser()?.id ?? null,
        captured_at: new Date().toISOString(),
      })
      .select()
      .single<MediaItem>();

    if (insertError) throw insertError;
    return item;
  }

  async uploadAvatar(userId: string, file: File): Promise<string> {
    const { data, error } = await this.supabase.functions.invoke(
      'drive-upload-url',
      {
        body: {
          fileName: `avatar-${userId}-${Date.now()}-${file.name}`,
          mimeType: file.type || 'image/jpeg',
          fileSize: file.size,
        },
      },
    );
    if (error) throw error;
    const uploadUrl = (data as { uploadUrl?: string } | null)?.uploadUrl;
    if (!uploadUrl) throw new Error('No se pudo obtener la URL de subida');

    const uploadRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'image/jpeg' },
      body: file,
    });
    if (!uploadRes.ok) {
      throw new Error('Falló la subida del avatar a Google Drive');
    }

    const uploaded = (await uploadRes.json()) as { id?: string };
    if (!uploaded.id) throw new Error('Google Drive no devolvió el file id');
    return `drive:${uploaded.id}`;
  }

  async resolveAvatarUrl(avatarUrl: string | null | undefined): Promise<string | null> {
    if (!avatarUrl) return null;
    if (avatarUrl.startsWith('drive:')) {
      const fileId = avatarUrl.slice(6).trim();
      if (!fileId) return null;
      return this.urlFor(fileId);
    }
    return avatarUrl;
  }

  async urlFor(driveFileId: string): Promise<string> {
    const token = await this.auth.accessToken();
    return `${environment.supabaseUrl}/functions/v1/drive-media?fileId=${encodeURIComponent(
      driveFileId,
    )}&token=${encodeURIComponent(token ?? '')}`;
  }

  async softDelete(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('media_items')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
  }
}
