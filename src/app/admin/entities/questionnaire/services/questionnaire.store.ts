import {computed, ErrorHandler, inject, Injectable, signal} from '@angular/core';
import {
  AppQuestion,
  AppQuestionnaire,
  AppQuestionnaireLanguage,
  AppQuestionnaireSchedule,
  QuestionnaireSource
} from "../models/questionnaire";
import {firstValueFrom} from "rxjs";
import {AppConfig, ConfigDto} from "../../config/models/config";
import {Params} from '@angular/router';
import {
  ProtocolDto,
  QuestionDto,
  QuestionnaireDto,
  SubProtocolDto
} from '../models/protocol';
import {ProjectStore} from '../../project/services/project.store';
import {SubjectStore} from '../../project-subject/services/subject.store';
import {PageEvent} from '@angular/material/paginator';
import {RbSort, TableElement} from '../../../shared/models/table.model';
import {
  FilterEvent
} from '../../../shared/components/data-table-filter/data-table-filter.component';
import {filterItems, paginateItems, sortItems} from '../../../shared/utils/store-helpers';
import {QuestionnaireService} from './questionnaire.service';
import {QuestionnaireConfigService} from './questionnaire-config.service';
import {IDENTIFIER_MAX_LENGTH} from '../../../../shared/utils/signal-form-validators';
import {checkValidation, toLocalWallClock} from '../dialogs/questionnaire-dialog/services/utils';

@Injectable({providedIn: 'root'})
export class QuestionnaireStore {
  private api = inject(QuestionnaireService);
  private configService = inject(QuestionnaireConfigService);
  private errorHandler = inject(ErrorHandler);

  private projectStore = inject(ProjectStore);
  private subjectStore = inject(SubjectStore);

  /** The level being edited (project, or project + subject), remembered from the last load; saves go there too. */
  private readonly level = signal<QuestionnaireLevel>({});
  /** Inherited questionnaires come from the project at subject level, and from the global level at project level. */
  readonly atSubjectLevel = computed(() => !!this.level().login);
  /** Questionnaires stored at this level: the only ones that are saved. */
  private readonly ownItems = signal<AppQuestionnaire[]>([]);
  /** Questionnaires inherited from higher levels; read-only here. */
  private readonly inheritedItems = signal<AppQuestionnaire[]>([]);

  /**
   * What participants at this level get: inherited questionnaires, unless one of the level's own has the same
   * name (an override), plus the level's own. Each is tagged with its source for the list.
   */
  readonly allItems = computed<AppQuestionnaire[]>(() => {
    const own = this.ownItems();
    const ownNames = new Set(own.map(q => q.name));
    const inheritedNames = new Set(this.inheritedItems().map(q => q.name));
    const tag = (q: AppQuestionnaire, source: QuestionnaireSource): AppQuestionnaire => ({...q, source});
    return [
      ...this.inheritedItems().filter(q => !ownNames.has(q.name)).map(q => tag(q, 'inherited')),
      ...own.map(q => tag(q, inheritedNames.has(q.name) ? 'override' : 'own')),
    ];
  });
  readonly selected = signal<AppQuestionnaire | null>(null);

  /**
   * The selected questionnaire's questions with isValid derived from the whole list. A change to one question
   * (add, edit, move, delete, translations, default language) can break references in others, so validity is
   * never stored while editing; it is recomputed here and written into the data on save.
   */
  readonly selectedQuestions = computed<AppQuestion[]>(() => {
    const questionnaire = this.selected();
    return questionnaire ? checkValidation(questionnaire.questions ?? [], questionnaire.defaultLanguage.code) : [];
  });
  readonly selectedQuestionsValid = computed(() => this.selectedQuestions().every(q => q.isValid));
  readonly total = computed(() => this.allItems().length);
  readonly loading = signal(false);
  readonly error = signal<Error | null>(null);

  readonly page = signal<PageEvent>({
    pageIndex: 0,
    pageSize: this.configService.getStoredPageSize(),
    length: 0,
  });
  readonly sort = signal<RbSort>({sortField: 'name', sortOrder: 'desc'});
  readonly filter = signal<FilterEvent>({});

  readonly items = computed<AppQuestionnaire[]>(() => {
    const filtered = filterItems(this.allItems(), this.filter() as Record<string, string | undefined>);
    const sorted = sortItems(filtered, this.sort());
    const {pageIndex, pageSize} = this.page();
    return paginateItems(sorted, {pageIndex, pageSize});
  });

  setPage(page: PageEvent) {
    this.configService.setStoredPageSize(page.pageSize);
    this.page.set(page);
  }

  toggleSort({name, sortable}: TableElement) {
    if (!sortable) return;
    this.sort.update(({sortOrder}) => ({
      sortField: name,
      sortOrder: sortOrder === 'asc' ? 'desc' : 'asc',
    }));
  }

  setFilter(filter: FilterEvent) {
    this.filter.set(filter);
  }

  applyQueryParams(queryParams: Params = {}) {
    this.page.set({
      pageIndex: +(queryParams['pageIndex'] ?? 0),
      pageSize: +(queryParams['pageSize'] ?? this.configService.getStoredPageSize()),
      length: 0,
    });
    this.sort.set({
      sortField: queryParams['sortField'] ?? 'name',
      sortOrder: queryParams['sortOrder'] ?? 'desc',
    });
    this.filter.set(this.buildFilter(queryParams));
  }

  private buildFilter(queryParams: Params): FilterEvent {
    return this.configService.getTableFilters().reduce<FilterEvent>((filter, {name}) => {
      filter[name] = queryParams[name];
      return filter;
    }, {});
  }

  async getAll(resolverOptions?: {projectId: string | null, subjectId: string | null}): Promise<boolean> {
    let project = this.projectStore.selected() ?? undefined;
    let subject = this.subjectStore.selected() ?? undefined;

    if (resolverOptions) {
      project = resolverOptions.projectId ? project : undefined;
      subject = resolverOptions.subjectId ? subject : undefined;
    }

    return this.load({projectName: project?.projectName, login: subject?.login});
  }

  private async load(level: QuestionnaireLevel): Promise<boolean> {
    this.loading.set(true);
    try {
      const [protocolBundle, questionBundle] = await Promise.all([
        firstValueFrom(this.api.getBundle('protocol-service', level.projectName, level.login)),
        firstValueFrom(this.api.getBundle('questionnaire-service', level.projectName, level.login)),
      ]);
      this.level.set(level);
      this.ownItems.set(this.toAppQuestionnaires(protocolBundle.config, questionBundle.config));
      this.inheritedItems.set(this.toAppQuestionnaires(protocolBundle.defaults ?? [], questionBundle.defaults ?? []));
      return true;
    } catch (e) {
      this.errorHandler.handleError(e);
      return false;
    } finally {
      this.loading.set(false);
    }
  }

  /** One level's questionnaires: each protocol config with the question configs of the same level. */
  private toAppQuestionnaires(protocolConfigs: ConfigDto[], questionConfigs: ConfigDto[]): AppQuestionnaire[] {
    const questions = questionConfigs.reduce((acc: Record<string, Record<string, QuestionDto[]>>, config) => {
      const {base, lang} = parseName(config.name);
      const parsed = parseJson<QuestionDto[]>(config.value);
      if (Array.isArray(parsed)) acc[base] = {...acc[base], [lang]: parsed};
      return acc;
    }, {});
    return protocolConfigs.flatMap(config => {
      const protocol = parseProtocol(config);
      return protocol ? [this.toAppQuestionnaire(protocol, questions[protocol.name])] : [];
    });
  }

  // These only publish a proposed list of the level's own questionnaires; ownItems changes only after the
  // server accepted it, so a failed save leaves nothing behind that a later save would publish.
  async add(entity: AppQuestionnaire): Promise<boolean> {
    return this.publish([...this.ownItems(), {...entity, id: entity.id ?? crypto.randomUUID()}]);
  }

  /** A new questionnaire of this level, also when the original is inherited. */
  async duplicate(entity: AppQuestionnaire): Promise<boolean> {
    return this.add({...entity, id: crypto.randomUUID(), name: this.copyName(entity.name)});
  }

  /** `<name>_copy`, then `<name>_copy2`, `<name>_copy3`, …; the name is shortened to stay a valid identifier. */
  private copyName(name: string): string {
    const taken = new Set(this.allItems().map(q => q.name));
    for (let n = 1; ; n++) {
      const suffix = n === 1 ? '_copy' : `_copy${n}`;
      const candidate = name.slice(0, IDENTIFIER_MAX_LENGTH - suffix.length) + suffix;
      if (!taken.has(candidate)) return candidate;
    }
  }

  /**
   * Saves a questionnaire at this level. For an inherited one this creates an override: a copy with the same
   * name and id, which replaces the inherited one here (e.g. switching it off for one subject).
   */
  async update(entity: AppQuestionnaire): Promise<boolean> {
    const own = this.ownItems();
    const exists = own.some(item => item.id === entity.id);
    return this.publish(exists ? own.map(item => item.id === entity.id ? entity : item) : [...own, entity]);
  }

  /** Starts an override of an inherited questionnaire, unchanged; see update(). */
  async override(entity: AppQuestionnaire): Promise<boolean> {
    return this.update(entity);
  }

  /** Removes a questionnaire of this level. For an override this resets to the inherited version. */
  async delete(entity: AppQuestionnaire): Promise<boolean> {
    return this.publish(this.ownItems().filter(item => item.id !== entity.id));
  }

  /** Saves `items` as the level's complete set: app-config replaces the level's configs with each request. */
  private async publish(items: AppQuestionnaire[]): Promise<boolean> {
    const {projectName, login} = this.level();
    // Questionnaires live at project or subject level only; never write the global level.
    if (!projectName) {
      this.error.set(new Error('Questionnaires can only be saved for a project or subject.'));
      return false;
    }
    const {protocols, questionnaires} = this.splitProtocolsAndQuestionnaires(items);

    // One protocol-service config per questionnaire, named after it, so app-config inherits per questionnaire.
    const protocolConfigs: AppConfig[] = protocols.map(protocol => ({
      name: protocol.name, value: JSON.stringify(protocol), search: '',
    }));
    const questionnaireConfigs: AppConfig[] = questionnaires.flatMap(q =>
      Object.entries(q.questions).map(([lang, questions]) => ({
        name: `${q.name}_${lang}`, value: JSON.stringify(questions), search: '',
      }))
    );

    this.loading.set(true);
    this.error.set(null);
    try {
      // Questions first, so a new or changed protocol never refers to questions that weren't saved.
      await firstValueFrom(this.api.publish(questionnaireConfigs, 'questionnaire-service', projectName, login));
      await firstValueFrom(this.api.publish(protocolConfigs, 'protocol-service', projectName, login));
      this.ownItems.set(items);
      // Only a refresh: the save already succeeded, and load reports its own errors.
      await this.load(this.level());
      return true;
    } catch (e) {
      this.error.set(e as Error);
      return false;
    } finally {
      this.loading.set(false);
    }
  }

  toAppQuestionnaire(protocol: ProtocolDto, questionnaire?: Record<string, QuestionDto[]>): AppQuestionnaire {
    return {
      ...protocol,
      version: "",
      modelVersion: "",
      questions: this.toAppQuestions(questionnaire),
      search: protocol.name,
    }
  }

  toAppQuestions(questionnaire: Record<string, QuestionDto[]> | undefined): AppQuestion[] {
    if (!questionnaire) return [];

    const result = new Map<string, AppQuestion>();

    for (const [lang, questions] of Object.entries(questionnaire)) {
      for (const question of questions) {
        // Use id if available, otherwise field_name
        const key = question.id ?? question.field_name;

        let appQuestion = result.get(key);

        if (!appQuestion) {
          appQuestion = {
            ...question,
            field_label: {},
            section_header: undefined,//{},
            field_note: undefined,//{},
            range: question.range ? {
              ...question.range,
              labelLeft: undefined,//{},
              labelRight: undefined,//{},
            }: undefined,
            select_choices_or_calculations: question.select_choices_or_calculations?.map(choice => ({
              code: choice.code,
              label: {},//undefined,//{},
            })),
            variable: question.variable ?? {},
          };
          result.set(key, appQuestion);
        }

        // Localized fields
        appQuestion.field_label[lang] = question.field_label;

        if (question.section_header) {
          appQuestion.section_header ??= {};
          appQuestion.section_header[lang] = question.section_header;
        }

        if (question.field_note) {
          appQuestion.field_note ??= {};
          appQuestion.field_note[lang] = question.field_note;
        }

        if (appQuestion.range && question.range) {
          if (question.range.labelLeft) {
            appQuestion.range.labelLeft ??= {};
            appQuestion.range.labelLeft[lang] = question.range.labelLeft;
          }

          if (question.range.labelRight) {
            appQuestion.range.labelRight ??= {};
            appQuestion.range.labelRight[lang] = question.range.labelRight;
          }
        }

        if (appQuestion.select_choices_or_calculations && question.select_choices_or_calculations) {
          question.select_choices_or_calculations.forEach((choice, index) => {
            appQuestion.select_choices_or_calculations![index].label[lang] = choice.label;
          });
        }
      }
    }

    return [...result.values()];
  }

  splitProtocolsAndQuestionnaires(questionnaires: AppQuestionnaire[]): {protocols: ProtocolDto[], questionnaires: QuestionnaireDto[]} {
    const result: {protocols: ProtocolDto[]; questionnaires: QuestionnaireDto[]} = {protocols: [], questionnaires: []};

    questionnaires.forEach(questionnaire => {
      const validatedQuestions = checkValidation(questionnaire.questions ?? [], questionnaire.defaultLanguage.code);
      const q: AppQuestionnaire = {
        ...questionnaire,
        questions: validatedQuestions,
        isQuestionsTabValid: validatedQuestions.every(question => question.isValid),
      };
      // Required tabs must have been completed (undefined = never opened); the others only fail when they report errors.
      const completed = (tabValid?: boolean) => tabValid === true;
      const noErrors = (tabValid?: boolean) => tabValid !== false;
      const isValid = completed(q.isGeneralTabValid)
        && noErrors(q.isCustomMessagesTabValid)
        && noErrors(q.isQuestionsTabValid)
        && (q.onDemand || (completed(q.isSchedulingTabValid) && noErrors(q.isNotificationsTabValid)));
      const {questions, search, source, ...rest} = q;
      const id = q.id ?? crypto.randomUUID();
      result.protocols.push({
        ...rest,
        id,
        type: q.onDemand ? 'on_demand' : undefined,
        protocol: this.toRadarSubProtocol(q.schedule),
        isValid: isValid,
        isActive: isValid ? !!q.isActive : false,

        name: q.name,
        languages: q.languages,
        defaultLanguage: q.defaultLanguage,
        onDemand: q.onDemand,
        showInCalendar: q.showInCalendar,
        estimatedCompletionTime: q.estimatedCompletionTime,
        isDemo: q.isDemo,
        order: q.order,
        autoNextEnabled: q.autoNextEnabled,
        editEnabled: q.editEnabled,
        previousEnabled: q.previousEnabled,
        title: q.title,
        description: q.description,
        showIntroduction: q.showIntroduction,
        startText: q.startText,
        endText: q.endText,
        warningEnabled: q.warningEnabled,
        warn: q.warn,
        isGeneralTabValid: q.isGeneralTabValid,
        isSchedulingTabValid: q.isSchedulingTabValid,
        isCustomMessagesTabValid: q.isCustomMessagesTabValid,
        isNotificationsTabValid: q.isNotificationsTabValid,
        isQuestionsTabValid: q.isQuestionsTabValid,
        isTranslationsTabValid: q.isTranslationsTabValid,
        variables: q.variables,
      });
      result.questionnaires.push({
        id,
        name: q.name,
        languages: q.languages.map(l => l.code.toString()),
        questions: this.toRadarQuestionsWrapper(q.questions ?? [], q.languages),
      });
    })
    return result;
  }

  toRadarQuestionsWrapper(appQuestions: AppQuestion[], languages: AppQuestionnaireLanguage[]): Record<string, QuestionDto[]> {
    const result: Record<string, QuestionDto[]> = {};
    for (const language of languages) {
      result[language.code] = this.toRadarQuestions(appQuestions, language);
    }
    return result;
  }

  // Missing translations are saved empty on purpose: completing them is the questionnaire author's
  // responsibility, and the dialog asks for confirmation before saving with any missing.
  toRadarQuestions(appQuestions: AppQuestion[], language: AppQuestionnaireLanguage): QuestionDto[] {
    return appQuestions.map(q => {
      return {
        ...q,
        field_label: q.field_label[language.code],
        section_header: q.section_header?.[language.code],
        select_choices_or_calculations: q.select_choices_or_calculations?.map(c => {
          return {
            code: c.code,
            label: c.label[language.code]
          }
        }),
        field_note: q.field_note?.[language.code],
        range: q.range ? {
          ...q.range,
          labelLeft: q.range?.labelLeft?.[language.code],
          labelRight: q.range?.labelRight?.[language.code]
        } : undefined,
      }
    });
  }

  toRadarSubProtocol(schedule: AppQuestionnaireSchedule | undefined):  SubProtocolDto | undefined {
    if (!schedule) return undefined;

    return {
      ...schedule,
      referenceTimestamp: schedule.relativeToReferenceTime ? toLocalWallClock(schedule.referenceTimestamp) : undefined,
      repeatProtocol: schedule.repeatedProtocol ? {...schedule.repeatProtocol!} : {unit: 'year', amount: '999'},
    };
  }
}

/**
 * Number of question texts that exist in the default language but are missing in another
 * language. They are saved empty; the dialog shows this count and asks for confirmation.
 */
export function countMissingTranslations(questionnaire: AppQuestionnaire): number {
  const defaultLang = questionnaire.defaultLanguage?.code;
  const otherLangs = (questionnaire.languages ?? []).map(l => l.code).filter(code => code !== defaultLang);
  if (!defaultLang || !otherLangs.length) return 0;

  const texts = (questionnaire.questions ?? []).flatMap(q => [
    q.field_label,
    q.section_header,
    q.field_note,
    q.range?.labelLeft,
    q.range?.labelRight,
    ...(q.select_choices_or_calculations ?? []).map(c => c.label),
  ]);

  return texts.reduce((count, text) => {
    if (!text?.[defaultLang]) return count;
    return count + otherLangs.filter(lang => !text[lang]).length;
  }, 0);
}


interface QuestionnaireLevel {
  projectName?: string;
  login?: string;
}

function parseJson<T>(value: string): T | undefined {
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

/** A protocol-service config's protocol, or undefined when it isn't one (e.g. an old `main` wrapper). */
function parseProtocol(config: ConfigDto): ProtocolDto | undefined {
  const protocol = parseJson<ProtocolDto | null>(config.value);
  return protocol?.name === config.name ? protocol : undefined;
}

function parseName(name: string): { base: string; lang: string } {
  const m = name.match(/^(.*)_(.+)$/);
  return m ? {base: m[1], lang: m[2]} : {base: name, lang: 'en'};
}

