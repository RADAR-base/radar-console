import {
  Component,
  computed,
  OnInit,
  output,
  signal,
  input
} from '@angular/core';
import {AppQuestion, AppQuestionnaire, AppQuestionnaireLanguage} from '../../../../../../../models/questionnaire';
import {MatButton} from '@angular/material/button';
import {MatCheckbox} from '@angular/material/checkbox';
import {ReplacePlaceholdersPipe} from '../../../pipes/replace-placeholders.pipe';
import {
  QuestionHeaderComponent
} from '../../question-header/question-header.component';
import {TranslateLangPipe} from '../../../pipes/translate-lang.pipe';

@Component({
  selector: 'app-checkbox-question',
  imports: [
    MatButton,
    MatCheckbox,
    ReplacePlaceholdersPipe,
    QuestionHeaderComponent,
    TranslateLangPipe,
  ],
  templateUrl: './checkbox-question.component.html'
})
export class CheckboxQuestionComponent implements OnInit {

  question = input.required<AppQuestion>();
  language = input.required<AppQuestionnaireLanguage>();
  questionnaire = input.required<AppQuestionnaire>();
  answer = input.required<{ value: string}>();

  protected isEditEnabled = true;
  valueChange = output<string[] | null>();

  protected previewItems = signal<Record<string, boolean>>({});

  // Same selection limits as the app's checkbox input (test-questionnaire-app checkbox-input.component.ts).
  protected minSelected = computed(() => parseLimit(this.question().text_validation_min));
  protected maxSelected = computed(() => parseLimit(this.question().text_validation_max));
  private selectedCount = computed(() => Object.values(this.previewItems()).filter(checked => checked).length);
  private maxReached = computed(() => {
    const max = this.maxSelected();
    return max !== undefined && this.selectedCount() >= max;
  });
  protected belowMin = computed(() => {
    const min = this.minSelected();
    return min !== undefined && this.selectedCount() < min;
  });

  protected isDisabled(code: string): boolean {
    return !this.isEditEnabled || (this.maxReached() && !this.previewItems()[code]);
  }

  ngOnInit(): void {
    this.isEditEnabled = this.questionnaire().editEnabled || !this.answer();
    this.previewItems.set(this.buildItems());
  }

  private buildItems(): Record<string, boolean> {
    return (this.question().select_choices_or_calculations ?? []).reduce((acc: Record<string, boolean>, item) => {
      acc[item.code] = this.answer()?.value?.includes(item.code) ?? false;
      return acc;
    }, {});
  }

  protected onInputChange(value: string | null) {
    if (value === null) {
      this.previewItems.set(
        (this.question().select_choices_or_calculations ?? []).reduce((acc: Record<string, boolean>, item) => {
          acc[item.code] = false;
          return acc;
        }, {}));
      this.valueChange.emit(null);
    } else {
      if (this.isDisabled(value)) return;
      this.previewItems.update(items => ({...items, [value]: !items[value]}));
      const res = Object.entries(this.previewItems()).filter(([, checked]) => checked).map(([code]) => code)
      this.valueChange.emit(this.belowMin() ? null : res);
    }
  }
}

function parseLimit(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const limit = Number(value);
  return Number.isFinite(limit) && limit > 0 ? limit : undefined;
}
