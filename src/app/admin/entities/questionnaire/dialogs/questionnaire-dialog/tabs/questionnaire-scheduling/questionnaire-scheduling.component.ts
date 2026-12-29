import {Component, effect, inject, signal, untracked} from '@angular/core';
import {MatDivider} from '@angular/material/list';
import {MatSlideToggle} from '@angular/material/slide-toggle';
import {TranslatePipe} from '@ngx-translate/core';
import {LocaleService} from '../../../../../../../core/locale/services/locale.service';
import {minWholeNumberError, requiredField} from '../../../../../../../shared/utils/signal-form-validators';
import {applyEach, applyWhen, form, FormField, validate} from '@angular/forms/signals';
import {CdkDrag, CdkDragDrop, CdkDropList} from '@angular/cdk/drag-drop';
import {FormsModule} from '@angular/forms';
import {MatIcon} from '@angular/material/icon';
import {MatIconButton} from '@angular/material/button';
import {AppQuestionnaire} from '../../../../models/questionnaire';
import {QuestionnaireStore} from '../../../../services/questionnaire.store';
import {dragDropStyles, minuteToOffset, moveItemInFormArray, offsetToMinute, toLocalWallClock} from '../../services/utils';
import {
  DateFormFieldComponent
} from '../../../../../../../shared/components/app-form-fields/date-form-field/date-form-field.component';
import {
  InputFormFieldComponent
} from '../../../../../../../shared/components/app-form-fields/input-form-field/input-form-field.component';
import {
  SelectFormFieldComponent
} from '../../../../../../../shared/components/app-form-fields/select-form-field/select-form-field.component';

export const UNITS = [
  { value: 'min', label: 'Minute' },
  { value: 'hour', label: 'Hour' },
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
];


export interface QuestionnaireSchedulingForm {
  relativeToReferenceTime: boolean;
  referenceTimestamp: string;
  repeatedProtocol: boolean;
  repeatProtocol: {
    unit: string;
    amount: string;
  };
  endRepeatDays: string;
  repeatQuestionnaire: {
    unit: string;
    unitsFromZero: {day: string; time: string;}[];
  };
  completionWindow: {
    unit: string;
    amount: string;
  };
}

@Component({
  selector: 'app-questionnaire-scheduling',
  templateUrl: 'questionnaire-scheduling.component.html',
  imports: [
    MatDivider,
    MatSlideToggle,
    TranslatePipe,
    FormField,
    CdkDrag,
    CdkDropList,
    FormsModule,
    MatIcon,
    MatIconButton,
    DateFormFieldComponent,
    InputFormFieldComponent,
    SelectFormFieldComponent
  ],
  styles: dragDropStyles
})
export class QuestionnaireSchedulingComponent {
  protected readonly UNITS = UNITS;

  protected store = inject(QuestionnaireStore);
  localeService = inject(LocaleService);

  _schedule = this.store.selected()?.schedule;

  protected model = signal<QuestionnaireSchedulingForm>({//this.dialogData.restoredModel ?? {
    ...this._schedule,
    relativeToReferenceTime: this._schedule?.relativeToReferenceTime ?? false,
    referenceTimestamp: this._schedule?.referenceTimestamp ?? '',
    repeatedProtocol: this._schedule?.repeatedProtocol ?? false,
    repeatProtocol: {
      unit: this._schedule?.repeatProtocol?.unit ?? '',
      amount: this._schedule?.repeatProtocol?.amount ?? '',
    },
    endRepeatDays: this._schedule?.endRepeatDays ?? '',
    repeatQuestionnaire: {
      unit: 'min',
      unitsFromZero: this.minutesToOffsets(this._schedule?.repeatQuestionnaire?.unitsFromZero) ?? [{day: '0', time: ''}],
    },
    completionWindow: {
      unit: this._schedule?.completionWindow?.unit ?? '',
      amount: this._schedule?.completionWindow?.amount ?? '',
    },
  });

  protected form = form(this.model, (schema) => {
    requiredField(schema.repeatQuestionnaire.unitsFromZero);
    applyEach(schema.repeatQuestionnaire.unitsFromZero, (item) => {
      requiredField(item.day);
      requiredField(item.time);
      validate(item.day, ({value}) => minWholeNumberError(value(), 0));
    })

    requiredField(schema.completionWindow.amount);
    requiredField(schema.completionWindow.unit);
    validate(schema.completionWindow.amount, ({value}) => minWholeNumberError(value(), 1));


    applyWhen(schema, ({valueOf}) => valueOf(schema.relativeToReferenceTime),
      (schemaPath) => {
        requiredField(schemaPath.referenceTimestamp);
      },
    );
    applyWhen(schema, ({valueOf}) => valueOf(schema.repeatedProtocol),
      (schemaPath) => {
        requiredField(schemaPath.repeatProtocol.amount);
        requiredField(schemaPath.repeatProtocol.unit);
        // 0 or a negative amount would never advance the app's scheduling loop.
        validate(schemaPath.repeatProtocol.amount, ({value}) => minWholeNumberError(value(), 1));
        validate(schemaPath.endRepeatDays, ({value}) => minWholeNumberError(value(), 1));
      },
    );
  });

  constructor() {
    effect(() => {
      const model = this.model();
      const entity = untracked(() => this.store.selected());
      const updated = {
        ...entity,
        schedule: {
          ...entity?.schedule,
          ...model,
          // The datepicker holds a Date; store the text the app reads.
          referenceTimestamp: toLocalWallClock(model.referenceTimestamp as string | Date),
          endRepeatDays: model.repeatedProtocol && model.endRepeatDays ? model.endRepeatDays : undefined,
          repeatQuestionnaire: {
            unit: 'min',
            unitsFromZero: this.offsetsToMinutes(model.repeatQuestionnaire.unitsFromZero), //{day: string; time: string;}[];
          },
        },
        isSchedulingTabValid: this.form().valid()
      } as AppQuestionnaire;

      // if (!updated.schedule?.repeatedProtocol) {
      //   delete updated.schedule?.repeatProtocol;
      // }
      //
      // if (!updated.schedule?.relativeToReferenceTime) {
      //   delete updated.schedule?.referenceTimestamp;
      // }
      this.store.selected.set({...updated});
    });
  }

  addTime() {
    this.model.update(model => ({
      ...model,
      repeatQuestionnaire: {
        ...model.repeatQuestionnaire,
        unitsFromZero: [...model.repeatQuestionnaire.unitsFromZero, {day: '0', time: ''}],
      }
    }))
  }

  removeTime(index: number) {
    this.model.update(model => ({
      ...model,
      repeatQuestionnaire: {
        ...model.repeatQuestionnaire,
        unitsFromZero: model.repeatQuestionnaire.unitsFromZero.filter((_, i) => i !== index),
      }
    }))
  }

  onDrop(event: CdkDragDrop<string[]>) {
    moveItemInFormArray(this.form.repeatQuestionnaire.unitsFromZero, event.previousIndex, event.currentIndex);
  }

  minutesToOffsets(minutes?: string[]): { day: string; time: string; }[] {
    if (!minutes) return [{day: '0', time: ''}];
    return minutes?.map(m => minuteToOffset(Number(m))) ?? [];
  }

  offsetsToMinutes(offsets: { day: string; time: string; }[]): string[] {
    return offsets.map(o => `${offsetToMinute(o.day, o.time)}`); //`${(Number(o.day) * ) + Number(o.time)}`);
  }
}

