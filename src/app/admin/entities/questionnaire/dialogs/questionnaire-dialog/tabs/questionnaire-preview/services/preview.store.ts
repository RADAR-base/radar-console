import {Injectable, signal} from "@angular/core";
import {AnswerWithTimeLog} from '../models/kafka';
import {PREVIEW_TRANSLATIONS} from './preview-translations';
import {AppQuestionnaireLanguage, DEFAULT_LANGUAGE} from '../../../../../models/questionnaire';
import {VariablesInputForm} from '../components/preview-placeholder-form/preview-placeholder-form.component';


@Injectable({providedIn: 'root'})
export class PreviewStore {
  answers = signal<Record<string, AnswerWithTimeLog[]>>({});
  language = signal<AppQuestionnaireLanguage>(DEFAULT_LANGUAGE);
  variables = signal<VariablesInputForm>([]);

  /** A participant-facing string in the preview language (English when missing), with {{name}} params filled in. */
  translate(key: string, params: Record<string, unknown> = {}): string {
    const texts = PREVIEW_TRANSLATIONS[key];
    const text = texts?.[this.language().code] ?? texts?.[DEFAULT_LANGUAGE.code] ?? key;
    return text.replace(/\{\{\s*(\w+)\s*}}/g, (_, name: string) => String(params[name] ?? ''));
  }
}



