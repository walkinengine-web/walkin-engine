import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { GoogleMapsBrowserProvider } from '../seo/rank/google-maps-browser.provider';
import { DataForSeoLocalProvider } from '../seo/rank/dataforseo-local.provider';
import { SerperLocalProvider } from '../seo/rank/serper-local.provider';
import { GeoGridService } from './geo-grid.service';

/**
 * Registers the location-aware provider into the geo-grid service.
 *
 * The geo grid plans real lat/long cells around the business and asks the
 * registered provider for each cell's local rank. Preference order:
 *   1. The licensed Serper.dev local-pack provider (compliant, when
 *      SERPER_API_KEY is set) — the policy-correct default.
 *   2. The licensed DataForSEO local/maps provider (compliant, when its
 *      login/password are set).
 *   3. The browser-based Google Maps provider (dev-only opt-in, non-compliant)
 *      — used only as a fallback when no licensed provider has credentials.
 *
 * When none is available the grid stays honest: every cell is UNAVAILABLE
 * (grey), never a fabricated position.
 */
@Injectable()
export class GeoGridProviderWiring implements OnModuleInit {
  private readonly logger = new Logger(GeoGridProviderWiring.name);

  constructor(
    private readonly geoGrid: GeoGridService,
    private readonly mapsProvider: GoogleMapsBrowserProvider,
    private readonly dfseoLocal: DataForSeoLocalProvider,
    private readonly serperLocal: SerperLocalProvider,
  ) {}

  onModuleInit() {
    if (this.serperLocal.isConfigured()) {
      this.geoGrid.setProvider(this.serperLocal);
      this.logger.log(`Geo-grid provider: licensed ${this.serperLocal.name} (Serper.dev local pack). Note: live credit/entitlement is not proven at boot — a failed cell reports ERROR, not a rank.`);
      return;
    }

    if (this.dfseoLocal.isConfigured()) {
      this.geoGrid.setProvider(this.dfseoLocal);
      this.logger.log(`Geo-grid provider: licensed ${this.dfseoLocal.name} (DataForSEO local/maps). Note: module entitlement is not proven live — a failed cell reports ERROR, not a rank.`);
      return;
    }

    this.geoGrid.setProvider(this.mapsProvider);
    if (this.mapsProvider.isConfigured()) {
      this.logger.warn(`Geo-grid provider: browser ${this.mapsProvider.name} (${this.mapsProvider.executablePath}) — dev opt-in only, non-compliant. Set SERPER_API_KEY (or DATAFORSEO_LOGIN/PASSWORD) to use a licensed provider.`);
    } else {
      this.logger.warn('Geo-grid has no available location-aware provider — cells will report UNAVAILABLE. Set SERPER_API_KEY (or DataForSEO credentials) for the licensed path, or the dev opt-in browser path.');
    }
  }
}
