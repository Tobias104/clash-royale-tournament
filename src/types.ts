import type { Game } from '../supabase/functions/_shared/series.ts';

export type Role = 'owner' | 'admin' | 'organizer' | 'moderator';
export interface Tournament {
  id: string;
  name: string;
  size: 8 | 16;
  status: 'draft' | 'live' | 'finished';
  sync_enabled: boolean;
  bo_overrides: Record<string, unknown>;
  start_at: string | null;
  finished_at: string | null;
  champion_id: string | null;
  runner_up_id: string | null;
  created_at: string;
  planned_start: string | null;
  schedule_published_at: string | null;
  est_bo3_min?: number;
  est_bo5_min?: number;
}
export interface Participant {
  id: string;
  tournament_id: string;
  slot: number;
  display_name: string;
  player_tag: string;
  clan_name: string | null;
  country: string | null;
  clan_logo_url: string | null;
  clan_tag?: string | null;
  clan_logo_bg?: string | null;
}

export type GameRow = Game & { tournament_id: string; match_id: string };
export interface ScheduleRow { tournament_id: string; match_id: string; scheduled_at: string; conditional: boolean }
