import {
  Component,
  output,
  input, OnInit
} from '@angular/core';
import {AppQuestion, AppQuestionnaire, AppQuestionnaireLanguage} from '../../../../../../../models/questionnaire';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerInputEvent,
  MatDatepickerToggle
} from '@angular/material/datepicker';
import {MatFormField, MatInput, MatSuffix} from '@angular/material/input';
import {MatButton} from '@angular/material/button';
import {
  QuestionHeaderComponent
} from '../../question-header/question-header.component';
import {ReplacePlaceholdersPipe} from '../../../pipes/replace-placeholders.pipe';
import {TranslateLangPipe} from '../../../pipes/translate-lang.pipe';
import {fromUtcDateValue, toUtcDateValue} from '../../../../../services/utils';
import {isValid, parseISO} from 'date-fns';

@Component({
  selector: 'app-date-question',
  imports: [
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatFormField,
    MatInput,
    MatSuffix,
    MatButton,
    QuestionHeaderComponent,
    ReplacePlaceholdersPipe,
    TranslateLangPipe,
  ],
  providers: [ReplacePlaceholdersPipe],
  templateUrl: './date-question.component.html'
})
export class DateQuestionComponent implements OnInit {
  protected readonly Number = Number;

  question = input.required<AppQuestion>();
  questionnaire = input.required<AppQuestionnaire>();
  language = input.required<AppQuestionnaireLanguage>();
  answer = input.required<{ value: string}>();

  protected isEditEnabled = true;
  valueChange = output<string | null>();

  protected error: string | null = null;

  ngOnInit(): void {
    this.isEditEnabled = this.questionnaire().editEnabled || !this.answer();
  }

  protected get dateValue(): Date | null {
    if (!this.answer()?.value) return null;

    return fromUtcDateValue(this.answer().value);
  }

  protected onDateInputChange(event: MatDatepickerInputEvent<Date> | null) {
    if (event === null) {
      return this.valueChange.emit(null);
    }
    const value = event.value;
    if (!value) return;
    this.valueChange.emit(toUtcDateValue(value));
  }

  /** A limit as the local day the datepicker needs: "yyyy-MM-dd" text, or a stored epoch-ms date value. */
  protected toLimitDate(value: string | undefined): Date | null {
    if (!value) return null;
    if (/^\d+$/.test(value)) return fromUtcDateValue(value);
    const date = parseISO(value);
    return isValid(date) ? date : null;
  }

}
