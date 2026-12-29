import {inject, Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {TranslateLoader, TranslationObject} from '@ngx-translate/core';
import {catchError, forkJoin, map, Observable, of} from 'rxjs';
import {ConfigurationService} from '../configuration/services/configuration.service';

const DEFAULT_TRANSLATIONS_PATH = 'assets/i18n/';

/**
 * Loads the console's built-in translations and lays the configured ones (`translationsBaseUrl`, e.g. an
 * instance's config repo) over them. Configured texts win; keys they don't have come from the console,
 * so texts added in the console work without copying them into every config.
 */
@Injectable({providedIn: 'root'})
export class RuntimeConfigTranslateLoader implements TranslateLoader {

  private readonly configurationService = inject(ConfigurationService);
  private readonly http = inject(HttpClient);

  getTranslation(lang: string): Observable<TranslationObject> {
    const fileName = `${lang}.json`;
    const builtInUrl = this.buildTranslationUrl(this.defaultBaseUrl(), fileName);
    const { translationsBaseUrl } = this.configurationService.customLocalization() ?? {};
    const configuredUrl = translationsBaseUrl ? this.buildTranslationUrl(translationsBaseUrl, fileName) : undefined;

    if (!configuredUrl || this.sameUrl(configuredUrl, builtInUrl)) {
      return this.http.get<TranslationObject>(builtInUrl);
    }

    // Either file may be missing (e.g. a language only the config provides); use whatever loads.
    return forkJoin([this.load(builtInUrl), this.load(configuredUrl)]).pipe(
      map(([builtIn, configured]) => mergeTranslations(builtIn, configured)),
    );
  }

  private load(url: string): Observable<TranslationObject> {
    return this.http.get<TranslationObject>(url).pipe(catchError(() => of({})));
  }

  private sameUrl(a: string, b: string): boolean {
    try {
      const base = typeof document === 'undefined' ? 'http://localhost/' : document.baseURI;
      return new URL(a, base).href === new URL(b, base).href;
    } catch {
      return a === b;
    }
  }

  private buildTranslationUrl(baseUrl: string | undefined, fileName: string): string {
    const base = baseUrl || this.defaultBaseUrl();
    return `${base.replace(/\/+$/, '')}/${fileName.replace(/^\/+/, '')}`;
  }

  private defaultBaseUrl(): string {
    if (typeof document === 'undefined' || !document.baseURI) {
      return DEFAULT_TRANSLATIONS_PATH;
    }

    try {
      return new URL(DEFAULT_TRANSLATIONS_PATH, document.baseURI).href;
    } catch {
      return DEFAULT_TRANSLATIONS_PATH;
    }
  }
}

/** Deep merge: nested groups are merged key by key, everything else in `override` replaces `base`. */
export function mergeTranslations(base: TranslationObject, override: TranslationObject): TranslationObject {
  const result: TranslationObject = {...base};
  for (const [key, value] of Object.entries(override)) {
    const current = result[key];
    result[key] = isGroup(current) && isGroup(value)
      ? mergeTranslations(current as TranslationObject, value as TranslationObject)
      : value;
  }
  return result;
}

function isGroup(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
