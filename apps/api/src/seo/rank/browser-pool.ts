import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import { chromium, Browser, BrowserContext } from 'playwright-core';

/**
 * A single reusable Chromium instance for browser-based (Google Maps) rank
 * checks. playwright-core drives an already-installed Chrome/Edge executable —
 * no browser download, no extra system packages.
 *
 * Honesty rules:
 *  - If no executable resolves, the pool is "not configured" and every check
 *    returns an honest API_ERROR (no fabricated positions).
 *  - The browser is launched lazily once and reused; contexts are created
 *    per-check and closed after, so parallel checks do not share state.
 */
@Injectable()
export class BrowserPool implements OnModuleDestroy {
  private readonly logger = new Logger(BrowserPool.name);
  private browser: Browser | null = null;
  private launchPromise: Promise<Browser> | null = null;

  private readonly executable: string | null;
  private readonly headless: boolean;
  private readonly timeoutMs: number;
  private readonly userAgent: string;

  constructor(private readonly config: ConfigService) {
    this.executable = this.resolveExecutable();
    this.headless = this.config.get('LOCAL_RANK_HEADLESS', 'true') !== 'false';
    this.timeoutMs = parseInt(this.config.get('LOCAL_RANK_TIMEOUT_MS', '90000'), 10) || 90000;
    this.userAgent =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    if (this.executable) {
      this.logger.log(`Local rank browser available: ${this.executable}`);
    } else {
      this.logger.warn(
        'No Chrome/Edge executable found for local rank checks. Set LOCAL_RANK_BROWSER_EXECUTABLE to a chrome/edge path.',
      );
    }
  }

  /** True when a drivable browser executable was found. */
  isConfigured(): boolean {
    return Boolean(this.executable);
  }

  get executablePath(): string | null {
    return this.executable;
  }

  get timeout(): number {
    return this.timeoutMs;
  }

  /** Lazy singletons: one launch per process, safe to call from many checks. */
  async acquire(): Promise<Browser> {
    if (!this.executable) {
      throw new Error('No local rank browser executable found (LOCAL_RANK_BROWSER_EXECUTABLE unset / not installed).');
    }
    if (this.browser && !this.browser.isConnected()) {
      this.browser = null;
    }
    if (!this.browser) {
      this.launchPromise = this.launchPromise ?? chromium.launch({
        executablePath: this.executable,
        headless: this.headless,
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
      });
      this.browser = await this.launchPromise;
      this.launchPromise = null;
      this.logger.log('Local rank browser launched');
    }
    return this.browser;
  }

  /** Per-check isolated context with a real browser fingerprint (not "HeadlessChrome"). */
  async newContext(opts: { locale?: string } = {}): Promise<BrowserContext> {
    const browser = await this.acquire();
    return browser.newContext({
      userAgent: this.userAgent,
      locale: opts.locale || 'en-US',
      viewport: { width: 1366, height: 900 },
    });
  }

  onModuleDestroy(): void {
    if (this.browser) {
      this.browser.close().catch(() => {});
      this.browser = null;
    }
  }

  /** Env override first; then well-known install locations (multi-drive Windows friendly). */
  private resolveExecutable(): string | null {
    const fromEnv = this.config.get('LOCAL_RANK_BROWSER_EXECUTABLE', '');
    if (fromEnv) {
      return fs.existsSync(fromEnv) ? fromEnv : null;
    }
    const candidates = [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      'E:/Program Files/Google/Chrome/Application/chrome.exe',
      'E:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/snap/bin/chromium',
    ];
    return candidates.find((c) => fs.existsSync(c)) ?? null;
  }
}
