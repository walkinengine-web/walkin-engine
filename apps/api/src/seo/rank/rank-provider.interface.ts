import { Injectable, Logger } from '@nestjs/common';

export interface RankCheckResult {
  provider: string;
  status: 'OBSERVED' | 'NOT_FOUND' | 'API_ERROR';
  // Observed SERP position, or null when not found within the checked depth.
  // NEVER 0 or 101 — "not found" is represented by status + notFound flag.
  position: number | null;
  url?: string;
  notFound: boolean;
  checkDepth?: number;
  searchVolume?: number | null;
  error?: string;
  // Recorded so the UI can prove which provider produced the observation.
  requestedAt: Date;
}

export interface RankProvider {
  readonly name: string;
  /** True when credentials exist; does not prove API entitlement. */
  isConfigured(): boolean;
  checkRank(keyword: string, options: { country: string; device: string; targetUrl?: string; depth?: number }): Promise<RankCheckResult>;
}

@Injectable()
export abstract class BaseRankProvider {
  abstract readonly name: string;
  private _logger?: Logger;
  /**
   * Lazy so subclasses' `name` fields are initialized before first use —
   * a `readonly` field initializer would run before derived-field init and
   * trip TS's use-before-initialization checks.
   */
  protected get logger(): Logger {
    if (!this._logger) this._logger = new Logger('RankProvider:' + this.name);
    return this._logger;
  }
  abstract isConfigured(): boolean;
  abstract checkRank(keyword: string, options: { country: string; device: string; targetUrl?: string; depth?: number }): Promise<RankCheckResult>;
}
