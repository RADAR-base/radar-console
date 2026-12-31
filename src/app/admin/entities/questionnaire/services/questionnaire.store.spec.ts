import {TestBed} from '@angular/core/testing';
import {signal} from '@angular/core';
import {of} from 'rxjs';
import {QuestionnaireStore} from './questionnaire.store';
import {QuestionnaireService} from './questionnaire.service';
import {QuestionnaireConfigService} from './questionnaire-config.service';
import {ProjectStore} from '../../project/services/project.store';
import {SubjectStore} from '../../project-subject/services/subject.store';
import {AppConfig, ConfigBundleDto, ConfigDto} from '../../config/models/config';
import {AppQuestionnaire} from '../models/questionnaire';
import {ProtocolDto, QuestionDto} from '../models/protocol';

/** app-config for one subject: `defaults` is what the project stores, `config` what the subject stores. */
class FakeAppConfig {
  stored: Record<string, ConfigDto[]> = {'protocol-service': [], 'questionnaire-service': []};
  inherited: Record<string, ConfigDto[]> = {'protocol-service': [], 'questionnaire-service': []};
  posts: {clientId: string, configs: AppConfig[], projectId?: string, subjectId?: string}[] = [];

  getBundle(clientId: string) {
    return of<ConfigBundleDto>({clientId, scope: 'user', config: this.stored[clientId], defaults: this.inherited[clientId]});
  }

  publish(configs: AppConfig[], clientId: string, projectId?: string, subjectId?: string) {
    this.posts.push({clientId, configs, projectId, subjectId});
    this.stored[clientId] = configs.map(({name, value}) => ({name, value})); // app-config replaces the level
    return this.getBundle(clientId);
  }
}

const protocol = (name: string, overrides: Partial<ProtocolDto> = {}): ProtocolDto => ({
  id: `${name}-id`,
  name,
  languages: [{code: 'en', label: 'English'}],
  defaultLanguage: {code: 'en', label: 'English'},
  onDemand: true,
  endText: {en: 'Thanks'},
  isGeneralTabValid: true,
  isActive: true,
  ...overrides,
} as ProtocolDto);
const protocolConfig = (dto: ProtocolDto): ConfigDto => ({name: dto.name, value: JSON.stringify(dto)});
const questionsConfig = (name: string, label: string): ConfigDto => ({
  name: `${name}_en`,
  value: JSON.stringify([{id: 'q1', field_name: 'q1', field_type: 'text', field_label: label, required_field: true, isActive: true}] as QuestionDto[]),
});

describe('QuestionnaireStore levels', () => {
  let store: QuestionnaireStore;
  let appConfig: FakeAppConfig;
  const project = signal<{projectName: string} | null>({projectName: 'study'});
  const subject = signal<{login: string} | null>({login: 'sub-1'});

  beforeEach(async () => {
    project.set({projectName: 'study'});
    subject.set({login: 'sub-1'});
    appConfig = new FakeAppConfig();
    appConfig.inherited['protocol-service'] = [protocolConfig(protocol('phq')), protocolConfig(protocol('gad'))];
    appConfig.inherited['questionnaire-service'] = [questionsConfig('phq', 'project label'), questionsConfig('gad', 'gad label')];

    TestBed.configureTestingModule({
      providers: [
        {provide: QuestionnaireService, useValue: appConfig},
        {provide: ProjectStore, useValue: {selected: project}},
        {provide: SubjectStore, useValue: {selected: subject}},
        {provide: QuestionnaireConfigService, useValue: {getStoredPageSize: () => 10, getTableFilters: () => []}},
      ],
    });
    store = TestBed.inject(QuestionnaireStore);
  });

  const sources = () => store.allItems().map(q => [q.name, q.source]);
  const find = (name: string) => store.allItems().find(q => q.name === name)!;
  const savedNames = (clientId: string) => appConfig.stored[clientId].map(c => c.name);

  it('lists inherited questionnaires read-only and the level\'s own ones, skipping configs that are not protocols', async () => {
    appConfig.stored['protocol-service'] = [
      protocolConfig(protocol('diary')),
      {name: 'main', value: JSON.stringify({protocols: [protocol('old')]})},
    ];

    await store.getAll({projectId: 'study', subjectId: 'sub-1'});

    expect(sources()).toEqual([['phq', 'inherited'], ['gad', 'inherited'], ['diary', 'own']]);
    expect(find('phq').questions[0].field_label).toEqual({en: 'project label'});
  });

  it('shows an own questionnaire with an inherited name as an override, with its own questions', async () => {
    appConfig.stored['protocol-service'] = [protocolConfig(protocol('phq', {title: {en: 'Subject'}}))];
    appConfig.stored['questionnaire-service'] = [questionsConfig('phq', 'subject label')];

    await store.getAll({projectId: 'study', subjectId: 'sub-1'});

    expect(sources()).toEqual([['gad', 'inherited'], ['phq', 'override']]);
    expect(find('phq').title).toEqual({en: 'Subject'});
    expect(find('phq').questions[0].field_label).toEqual({en: 'subject label'});
  });

  it('saves only the level\'s own questionnaires, one protocol config each, at the loaded level', async () => {
    await store.getAll({projectId: 'study', subjectId: 'sub-1'});

    await store.add({...find('phq'), id: 'diary-id', name: 'diary', source: undefined});

    expect(savedNames('protocol-service')).toEqual(['diary']);
    expect(savedNames('questionnaire-service')).toEqual(['diary_en']);
    expect(appConfig.posts.every(p => p.projectId === 'study' && p.subjectId === 'sub-1')).toBe(true);
    const saved = JSON.parse(appConfig.stored['protocol-service'][0].value);
    expect(saved.name).toBe('diary');
    expect(saved.source).toBeUndefined();
    expect(sources()).toEqual([['phq', 'inherited'], ['gad', 'inherited'], ['diary', 'own']]);
  });

  it('turns a change to an inherited questionnaire into an override, e.g. switching it off for one subject', async () => {
    await store.getAll({projectId: 'study', subjectId: 'sub-1'});

    await store.update({...find('gad'), isActive: false});

    expect(savedNames('protocol-service')).toEqual(['gad']);
    expect(savedNames('questionnaire-service')).toEqual(['gad_en']);
    expect(find('gad').source).toBe('override');
    expect(find('gad').isActive).toBe(false);
    expect(find('gad').id).toBe('gad-id');
    expect(find('phq').source).toBe('inherited');
  });

  it('resets an override to the inherited version by deleting it, clearing the level when nothing is left', async () => {
    await store.getAll({projectId: 'study', subjectId: 'sub-1'});
    await store.override(find('phq'));
    expect(find('phq').source).toBe('override');

    await store.delete(find('phq'));

    expect(savedNames('protocol-service')).toEqual([]);
    expect(savedNames('questionnaire-service')).toEqual([]);
    expect(sources()).toEqual([['phq', 'inherited'], ['gad', 'inherited']]);
  });

  it('duplicates an inherited questionnaire as a new own one, avoiding inherited names', async () => {
    appConfig.inherited['protocol-service'].push(protocolConfig(protocol('phq_copy')));
    await store.getAll({projectId: 'study', subjectId: 'sub-1'});

    await store.duplicate(find('phq'));

    expect(savedNames('protocol-service')).toEqual(['phq_copy2']);
    expect(find('phq_copy2').source).toBe('own');
    expect(find('phq_copy2').id).not.toBe('phq-id');
  });

  it('refuses to save at global level', async () => {
    project.set(null);
    subject.set(null);
    await store.getAll();

    expect(await store.add({...protocol('x'), questions: [], search: 'x', version: '', modelVersion: ''} as AppQuestionnaire)).toBe(false);
    expect(appConfig.posts).toEqual([]);
  });
});
