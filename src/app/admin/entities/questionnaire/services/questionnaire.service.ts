import {inject, Injectable} from '@angular/core';
import {Observable} from "rxjs";
import {AppConfig, ConfigBundleDto} from "../../config/models/config";
import {RadarbaseAppConfigService} from '../../../../core/configuration/services/radarbase-app-config.service';

/**
 * app-config access for questionnaires. Bundles are kept as-is: `config` holds the level's own entries and
 * `defaults` the inherited ones, which the store keeps apart (only own questionnaires are saved).
 */
@Injectable({providedIn: 'root'})
export class QuestionnaireService {
  private radarbaseAppConfigService = inject(RadarbaseAppConfigService);

  getBundle(clientId: string, projectId?: string, subjectId?: string): Observable<ConfigBundleDto> {
    return this.radarbaseAppConfigService.getRadarConfigBundle(clientId, projectId, subjectId);
  }

  /** Replaces every config the level has for this client. */
  publish(configs: AppConfig[], clientId: string, projectId?: string, subjectId?: string): Observable<ConfigBundleDto> {
    return this.radarbaseAppConfigService.postConfig(configs, clientId, projectId, subjectId);
  }
}
