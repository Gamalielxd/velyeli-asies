import { supabase, supabaseUrl } from './supabase';
import type { MediaItem } from './types';

export interface PickedMediaAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  type?: 'image' | 'video' | 'livePhoto' | 'pairedVideo' | null;
}

export async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? '';
}

export function driveMediaUrl(driveFileId: string, token: string): string {
  return `${supabaseUrl}/functions/v1/drive-media?fileId=${encodeURIComponent(
    driveFileId,
  )}&token=${encodeURIComponent(token)}`;
}

export function resolveAvatarUri(
  avatarUrl: string | null | undefined,
  token: string,
): string | null {
  if (!avatarUrl) return null;
  if (avatarUrl.startsWith('drive:')) {
    const fileId = avatarUrl.slice(6).trim();
    if (!fileId || !token) return null;
    return driveMediaUrl(fileId, token);
  }
  return avatarUrl;
}

export async function uploadAssetToDrive(
  asset: PickedMediaAsset,
  prefix = 'velyeli',
): Promise<{
  driveFileId: string;
  mimeType: string;
  fileSize: number;
  mediaType: 'IMAGE' | 'VIDEO';
}> {
  const isVideo =
    asset.type === 'video' || Boolean(asset.mimeType?.startsWith('video/'));
  const mimeType =
    asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
  const ext = isVideo ? 'mp4' : 'jpg';
  const rawName = asset.fileName || `${prefix}-${Date.now()}.${ext}`;
  const fileName = `${Date.now()}-${rawName}`;

  const localRes = await fetch(asset.uri);
  const blob = await localRes.blob();
  const fileSize = asset.fileSize || blob.size || 1;

  const { data, error } = await supabase.functions.invoke('drive-upload-url', {
    body: {
      fileName,
      mimeType,
      fileSize,
    },
  });

  if (error) throw error;
  const uploadUrl = (data as { uploadUrl?: string } | null)?.uploadUrl;
  if (!uploadUrl) {
    throw new Error('No se pudo obtener la URL de subida a Google Drive');
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType },
    body: blob,
  });

  if (!uploadRes.ok) {
    throw new Error('Falló la subida del archivo a Google Drive');
  }

  const uploaded = (await uploadRes.json()) as { id?: string };
  if (!uploaded.id) {
    throw new Error('Google Drive no devolvió el identificador del archivo');
  }

  return {
    driveFileId: uploaded.id,
    mimeType,
    fileSize,
    mediaType: isVideo ? 'VIDEO' : 'IMAGE',
  };
}

export async function loadMediaForSession(sessionId: string): Promise<MediaItem[]> {
  const { data, error } = await supabase
    .from('media_items')
    .select('*')
    .eq('session_id', sessionId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []) as MediaItem[];
}

export async function uploadSessionMedia(
  sessionId: string,
  asset: PickedMediaAsset,
  uploadedBy: string | null,
): Promise<MediaItem> {
  const uploaded = await uploadAssetToDrive(asset, 'recuerdo');
  const { data, error } = await supabase
    .from('media_items')
    .insert({
      session_id: sessionId,
      drive_file_id: uploaded.driveFileId,
      media_type: uploaded.mediaType,
      mime_type: uploaded.mimeType,
      file_size_bytes: uploaded.fileSize,
      uploaded_by: uploadedBy,
      captured_at: new Date().toISOString(),
    })
    .select()
    .single<MediaItem>();

  if (error) throw error;
  return data;
}

export async function softDeleteMediaItem(id: string): Promise<void> {
  const { error } = await supabase
    .from('media_items')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);

  if (error) throw error;
}
