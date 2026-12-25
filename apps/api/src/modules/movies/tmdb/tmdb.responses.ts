import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

// Only the fields the form uses. TMDB sends "" or null for missing dates and images.
export class TmdbSearchResult {
  @IsInt()
  @IsPositive()
  id!: number;

  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  original_title?: string | null;

  @IsOptional()
  @IsString()
  release_date?: string | null;

  @IsOptional()
  @IsString()
  poster_path?: string | null;
}

export class TmdbSearchPage {
  @IsInt()
  page!: number;

  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TmdbSearchResult)
  results!: TmdbSearchResult[];

  @IsInt()
  @Min(0)
  total_results!: number;
}

export class TmdbGenre {
  @IsInt()
  id!: number;

  @IsString()
  name!: string;
}

export class TmdbCastMember {
  @IsString()
  name!: string;

  @IsOptional()
  @IsNumber()
  order?: number | null;
}

export class TmdbCrewMember {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  job?: string | null;
}

export class TmdbCredits {
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TmdbCastMember)
  cast: TmdbCastMember[] = [];

  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TmdbCrewMember)
  crew: TmdbCrewMember[] = [];
}

export class TmdbVideo {
  @IsString()
  key!: string;

  @IsString()
  site!: string;

  @IsString()
  type!: string;

  @IsOptional()
  @IsBoolean()
  official?: boolean | null;

  @IsOptional()
  @IsString()
  iso_639_1?: string | null;
}

export class TmdbVideos {
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TmdbVideo)
  results: TmdbVideo[] = [];
}

export class TmdbMovie extends TmdbSearchResult {
  @IsOptional()
  @IsString()
  overview?: string | null;

  @IsOptional()
  @IsNumber()
  runtime?: number | null;

  @IsOptional()
  @IsString()
  backdrop_path?: string | null;

  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TmdbGenre)
  genres: TmdbGenre[] = [];

  @IsObject()
  @ValidateNested()
  @Type(() => TmdbCredits)
  credits: TmdbCredits = new TmdbCredits();

  @IsObject()
  @ValidateNested()
  @Type(() => TmdbVideos)
  videos: TmdbVideos = new TmdbVideos();
}
