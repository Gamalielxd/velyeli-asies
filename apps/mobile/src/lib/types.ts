export type SessionStatus = 'ACTIVE' | 'PENDING_DETAILS' | 'COMPLETED';
export type ThemeMode = 'AUTO_MONTHLY' | 'MANUAL';
export type SyncStatus = 'SYNCED' | 'PENDING_SYNC' | 'PENDING_DELETE';
export type UploadStatus = 'PENDING_UPLOAD' | 'UPLOADING' | 'SYNCED' | 'FAILED';

export interface AllowedUser {
  id: string;
  auth_user_id: string | null;
  email: string;
  display_name: string;
  birth_date: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  color_hex: string;
  icon_name: string;
  sort_order: number;
  is_default: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Session {
  id: string;
  category_id: string | null;
  title: string | null;
  started_at: string;
  ended_at: string | null;
  status: SessionStatus;
  had_intimacy: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MediaItem {
  id: string;
  session_id: string;
  drive_file_id: string;
  thumbnail_drive_file_id: string | null;
  media_type: 'IMAGE' | 'VIDEO';
  mime_type: string;
  file_size_bytes: number;
  uploaded_by: string | null;
  captured_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ImportantDate {
  id: string;
  system_key: string | null;
  title: string;
  description: string | null;
  date_type: 'ANNUAL_MILESTONE' | 'RECURRING_REMINDER' | 'ONE_TIME';
  event_date: string;
  recurrence_interval_days: number | null;
  recurrence_day_of_month: number | null;
  notify_days_before: number;
  last_completed_at: string | null;
  icon_name: string;
  color_hex: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Theme {
  id: string;
  name: string;
  is_custom: boolean;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  background_drive_file_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MonthlyThemeLink {
  month_number: number;
  name: string;
  theme_id: string | null;
  updated_at: string;
}

export interface AppSettings {
  id: number;
  first_met_date: string | null;
  relationship_start_date: string | null;
  onboarding_completed: boolean;
  theme_mode: ThemeMode;
  active_theme_id: string | null;
  updated_at: string;
}

export interface LocalSession extends Session {
  category_name?: string | null;
  category_color?: string | null;
  category_icon?: string | null;
  sync_status: SyncStatus;
}

export interface LocalMediaItem extends MediaItem {
  local_uri: string | null;
  upload_status: UploadStatus;
  sync_status: SyncStatus;
}

export interface GameRecord {
  id: string;
  user_id: string;
  year: number;
  month: number;
  best_score: number;
  games_played: number;
  updated_at: string;
  sync_status?: SyncStatus;
}

export interface SongDedication {
  id: string;
  youtube_video_id: string;
  youtube_url: string;
  song_title: string | null;
  message: string;
  start_seconds: number;
  end_seconds: number | null;
  video_duration_seconds: number | null;
  spotify_url: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SongDedicationInput {
  youtube_video_id: string;
  youtube_url: string;
  song_title: string | null;
  message: string;
  start_seconds: number;
  end_seconds: number | null;
  video_duration_seconds: number | null;
  spotify_url: string | null;
}

export interface DrawingStroke {
  t: 'pen' | 'eraser';
  c: string;
  s: number;
  o: number;
  p: number[];
}

export interface Drawing {
  id: string;
  title: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  background_color: string;
  canvas_size: number;
  created_by: string | null;
  completed_by: string | null;
  drive_file_id: string | null;
  drawing_date: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  deleted_at: string | null;
}

export interface DrawingLayer {
  id: string;
  drawing_id: string;
  name: string;
  z_index: number;
  created_by: string | null;
  visible: boolean;
  opacity: number;
  locked: boolean;
  strokes: DrawingStroke[];
  created_at: string;
  updated_at: string;
}

export interface OfflineAuth {
  userId: string;
  email: string;
  savedAt: string;
}

export interface CacheSnapshot {
  settings: AppSettings | null;
  users: AllowedUser[];
  categories: Category[];
  themes: Theme[];
  monthly: MonthlyThemeLink[];
  importantDates: ImportantDate[];
}

export const DEFAULT_THEME: Theme = {
  id: 'default',
  name: 'Velyeli',
  is_custom: false,
  primary_color: '#FF5C8A',
  secondary_color: '#FFB3C1',
  accent_color: '#FF758F',
  background_color: '#FFF5F7',
  surface_color: '#FFFFFF',
  background_drive_file_id: null,
  created_at: '',
  updated_at: '',
  deleted_at: null,
};
