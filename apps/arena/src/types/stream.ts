export interface TeamInfo {
  name: string;
  logo?: string;
}

export interface StreamSource {
  quality: string;
  url: string;
  live: boolean;
}

export interface SportStream {
  id?: string;
  name: string;
  category: string;
  league?: string;
  stream_key: string;
  match_timestamp: number;
  is_external?: boolean;
  thumbnail_url?: string;
  iframe: string;
  additional_sources: StreamSource[];
  team1?: TeamInfo;
  team2?: TeamInfo;
  viewers?: number;
}

export interface StreamsResponse {
  count: number;
  streams: SportStream[];
}

export interface SourcesResponse {
  stream_key: string;
  sources: StreamSource[];
}

export interface CategoriesResponse {
  categories: string[];
}
