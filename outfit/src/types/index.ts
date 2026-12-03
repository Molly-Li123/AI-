import type { ItemType, Style, Scene, Season } from '../../shared/options';
export interface OutfitFilters { itemType: ItemType | ''; style: Style | ''; scene: Scene | ''; season: Season | '' }
export interface Palette { id: string; name: string; colors: string[]; hex: string[]; note: string }
export interface ModelProfile { gender: '默认' | '女' | '男'; age?: number; height?: number; weight?: number }
export interface OutfitStrategy {
  id: string; title: string; description: string; items: string[]; direction: string;
  silhouette?: string; styling?: string; material?: string; background?: string; hairstyle?: string; palette?: Palette; requirements?: string; profile?: ModelProfile;
}
export interface OutfitResult extends OutfitStrategy { imageUrl: string | null; style: string; scene: string; season: string; error?: string }
export type ImageStatus = 'pending' | 'generating' | 'succeeded' | 'failed';
export interface OutfitVariant extends OutfitResult { status: ImageStatus; attempts: number; errorCode?: string; startedAt?: string; completedAt?: string; durationMs?: number; recoveryUrl?: string }
export interface OutfitGroup { id: string; title: string; direction: string; variants: OutfitVariant[] }
export interface GenerationRecord {
  id: string; createdAt: string; updatedAt: string; status: 'queued' | 'running' | 'completed' | 'incomplete';
  filters: OutfitFilters; requirements: string; profile: ModelProfile; originalName: string; referenceUrl: string;
  garmentTone?: import('../utils/trendLibrary').GarmentTone;
  groups: OutfitGroup[]; completed: number; total: number; failed: number;
  parentId?: string; regenerationRequirements?: string; startedAt?: string; completedAt?: string;
}
export type HistorySummary = Omit<GenerationRecord, 'groups'> & { coverUrl: string | null };
export interface UploadedItem { file: File; url: string; width: number; height: number }
