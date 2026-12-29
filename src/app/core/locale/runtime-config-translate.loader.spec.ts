import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {signal} from '@angular/core';
import {firstValueFrom} from 'rxjs';
import {mergeTranslations, RuntimeConfigTranslateLoader} from './runtime-config-translate.loader';
import {ConfigurationService} from '../configuration/services/configuration.service';

describe('RuntimeConfigTranslateLoader', () => {
  const localization = signal<{translationsBaseUrl?: string} | undefined>(undefined);
  let loader: RuntimeConfigTranslateLoader;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {provide: ConfigurationService, useValue: {customLocalization: localization}},
      ],
    });
    loader = TestBed.inject(RuntimeConfigTranslateLoader);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads only the built-in file without a configured URL', async () => {
    localization.set(undefined);
    const result = firstValueFrom(loader.getTranslation('en'));
    http.expectOne(req => req.url.endsWith('assets/i18n/en.json')).flush({A: 'built-in'});
    expect(await result).toEqual({A: 'built-in'});
  });

  it('lays configured texts over the built-in ones', async () => {
    localization.set({translationsBaseUrl: 'https://config.example/i18n/'});
    const result = firstValueFrom(loader.getTranslation('en'));
    http.expectOne(req => req.url.endsWith('assets/i18n/en.json') && !req.url.startsWith('https://config'))
      .flush({ADMIN: {title: 'Console', newKey: 'Only in console'}});
    http.expectOne('https://config.example/i18n/en.json').flush({ADMIN: {title: 'Custom'}});
    expect(await result).toEqual({ADMIN: {title: 'Custom', newKey: 'Only in console'}});
  });

  it('uses whichever file loads when the other is missing', async () => {
    localization.set({translationsBaseUrl: 'https://config.example/i18n/'});
    const result = firstValueFrom(loader.getTranslation('fa'));
    http.expectOne(req => req.url.endsWith('assets/i18n/fa.json') && !req.url.startsWith('https://config'))
      .flush('Not found', {status: 404, statusText: 'Not Found'});
    http.expectOne('https://config.example/i18n/fa.json').flush({A: 'Persian'});
    expect(await result).toEqual({A: 'Persian'});
  });
});

describe('mergeTranslations', () => {
  it('merges nested groups and lets the override win', () => {
    expect(mergeTranslations({a: {b: '1', c: '2'}, d: '3'}, {a: {b: 'x'}, e: '4'}))
      .toEqual({a: {b: 'x', c: '2'}, d: '3', e: '4'});
  });
});
