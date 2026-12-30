import {Component, inject, OnInit, signal, computed} from '@angular/core';
import {
  AppQuestion,
  AppQuestionConditionalLogic,
  AppQuestionnaireLanguage, QuestionType,
} from '../../../../models/questionnaire';
import {AnswerWithTimeLog} from './models/kafka';
import {ToolbarAction, ToolbarComponent} from './components/toolbar/toolbar.component';
import {JsonPipe} from '@angular/common';
import {MatIconButton} from '@angular/material/button';
import {QuestionComponent} from './components/question/question.component';
import {PreviewStore} from './services/preview.store';
import {QuestionnaireStore} from '../../../../services/questionnaire.store';
import {evaluateConditionalLogic} from './services/utils';
import {IntroductionPageComponent} from './components/introduction-page/introduction-page.component';
import {FinishPageComponent} from './components/finish-page/finish-page.component';
import {
  PreviewPlaceholderFormComponent
} from './components/preview-placeholder-form/preview-placeholder-form.component';
import {TranslatePipe} from '@ngx-translate/core';

@Component({
  selector: 'app-questionnaire-preview',
  templateUrl: 'questionnaire-preview.component.html',
  imports: [
    MatIconButton,
    QuestionComponent,
    ToolbarComponent,
    JsonPipe,
    IntroductionPageComponent,
    FinishPageComponent,
    PreviewPlaceholderFormComponent,
    TranslatePipe,
  ]
})
export class QuestionnairePreviewComponent implements OnInit {
  store = inject(QuestionnaireStore);
  previewStore = inject(PreviewStore);

  entity = this.store.selected()!;
  /** Questions with validity derived from the current list (see QuestionnaireStore.selectedQuestions). */
  private readonly questions = this.store.selectedQuestions();

  /** Questions the app skips (isValid: false), hidden here too; the template tells the author. */
  protected readonly hiddenInvalidCount = this.questions.filter(q => q.isActive && q.isValid === false).length;
  protected questionGroups = new Map<string, AppQuestion[]>();

  index = signal(-1);

  leftButtonEnabled = signal(false);
  rightButtonEnabled = signal(false);

  progress = computed(() => {
    const index = this.index();
    return {
      enabled: (!(index < 0 || index >= this.questionGroups.size)),
      current: index,
      total: this.questionGroups.size
    };
  });

  leftButtonLabel = computed(() => {
    const index = this.index();
    return index < 0 ? 'close' : 'previous';
  });

  rightButtonLabel = computed(() => {
    const index = this.index();
    return index >= this.questionGroups.size ? 'finish' : 'next';
  });

  private readonly AUTO_NEXT_QUESTION_TYPES: string[] = [
    QuestionType.RADIO,
    QuestionType.YESNO,
    QuestionType.CALC,
    QuestionType.AUDIO,
    QuestionType.RANGE,
    QuestionType.TIMED
  ];

  async ngOnInit(): Promise<void> {
    this.previewStore.answers.set({});
    await this.initQuestionnaire();
  }

  private async initQuestionnaire(): Promise<void> {
    // this.startTime = Date.now();
    this.questionGroups = this.groupQuestionsByMatrixGroup(this.questions);
    await this.startQuestionnaire();
  }

  groupQuestionsByMatrixGroup(questions: AppQuestion[]) {
    const groupedQuestions = new Map<string, AppQuestion[]>();
    const fieldNames = new Set<string>();

    for (const question of questions) {
      const {
        field_name,
        matrix_group_name,
        isActive,
        isValid
      } = question;

      if (fieldNames.has(field_name)) {
        throw new Error(`Duplicate field_name found: ${field_name}`);
      }
      fieldNames.add(field_name);

      const key = matrix_group_name ? matrix_group_name : field_name;

      const questions = groupedQuestions.get(key) ?? [];
      // Same rules as the app: skip invalid questions, and start from each question's own conditions.
      if (isActive && isValid !== false) {
        questions.push({
          ...question,
          visible: this.isVisible(question)
        });
        groupedQuestions.set(key, questions);
      }
    }
    return groupedQuestions;
  }

  async startQuestionnaire(): Promise<void> {
    if (this.index() !== -1) {//} || this.entity.showIntroduction === 'no') {
      this.index.update(value => value + 1);
    } else {
      this.rightButtonEnabled.set(true);
    }
  }

  async onAnswer(answer: AnswerWithTimeLog): Promise<void> {
    this.recordAnswer(answer);

    if (this.allRequiredFieldsAnswered(this.index())) {
      const group = Array.from(this.questionGroups.values())[this.index()];

      if (this.entity.autoNextEnabled && group.length === 1 && this.AUTO_NEXT_QUESTION_TYPES.includes(group[0].field_type)) {
        await this.nextQuestion(this.index());
      } else {
      this.rightButtonEnabled.set(true);
        }
    } else {
      this.rightButtonEnabled.set(false);
    }
  }

  private recordAnswer(answer: AnswerWithTimeLog): void {
    const answers = this.previewStore.answers();
    answers[answer.id] = [answer];
    this.previewStore.answers.update(() => ({...answers}));

    for (const group of this.questionGroups.values()) {
      for (const question of group) {
        question.visible = this.isVisible(question);
      }
    }
  }

  /**
   * Same as the app: variable questions are never shown. Here their values come from the preview's
   * placeholder form instead of the participant's data.
   */
  private resolveVariableGroup(group: AppQuestion[]): void {
    for (const question of group.filter(q => q.visible)) {
      const now = Date.now();
      const value = this.previewStore.variables().find(v => v.name === question.field_name)?.value ?? null;
      this.recordAnswer({id: question.field_name, type: question.field_type, value, startTime: now, endTime: now});
    }
  }

  private async nextQuestion(index: number): Promise<void> {
    const nextIndex = index + 1;

    if (nextIndex >= this.questionGroups.size) {
      this.index.update(() => nextIndex);
      return;
    }

    const group = Array.from(this.questionGroups.values())[nextIndex];
    if (group.some(q => q.visible) && group[0].field_type === QuestionType.VARIABLE) {
      this.resolveVariableGroup(group);
      await this.nextQuestion(nextIndex);
    } else if (group.some(q => q.visible)) {
      if (this.allRequiredFieldsAnswered(nextIndex)) {
        this.rightButtonEnabled.set(true);
      } else {
        this.rightButtonEnabled.set(false);
      }
      this.leftButtonEnabled.set(!!this.entity.previousEnabled);
      this.index.update(() => nextIndex);
    } else {
      await this.nextQuestion(nextIndex);
    }
  }

  private anyQuestionLeft(index: number): boolean {
    const groupedQuestionsKeys = [...this.questionGroups.keys()];
    const nextIndex = index + 1;
    if (nextIndex === groupedQuestionsKeys.length) {
      // this.rightButton.set({enabled: false, label: 'finish'})
      return false;
    }

    const questions = this.questionGroups.get(groupedQuestionsKeys[nextIndex]) ?? [];
    if (questions.some(q => q.visible)) {
      return true;
    } else {
      return this.anyQuestionLeft(nextIndex);
    }
  }

  private previousQuestion(index: number): void {
    const previousIndex = index - 1;

    if (previousIndex < 0) {
      this.index.update(() => -1);
      return;
    }

    const group = Array.from(this.questionGroups.values())[previousIndex];
    // Stepping back onto a variable group would resolve it again and jump forward, so skip it.
    if (group[0]?.field_type !== QuestionType.VARIABLE && group.some(q => q.visible)) {
      this.leftButtonEnabled.set(!!this.entity.previousEnabled);
      this.rightButtonEnabled.set(true);
      this.index.update(() => previousIndex);
    } else {
      this.previousQuestion(previousIndex);
    }
  }

  private isVisible(question: AppQuestion) {
    if (!question.conditionalLogic || question.conditionalLogic.length === 0) {
      return true;
    } else {
      return this.conditionalLogicPass(question.conditionalLogic);
    }
  }

  private conditionalLogicPass(conditionalLogic: AppQuestionConditionalLogic): boolean {
    const answersArray:  AnswerWithTimeLog[] = Object.values(this.previewStore.answers()).flat();
    const _answers = answersArray.reduce((acc: Record<string, AnswerWithTimeLog>, answer) => {
      acc[answer.id] = answer;
      return acc;
    }, {});
    return evaluateConditionalLogic(_answers, conditionalLogic);
  }

  private allRequiredFieldsAnswered(index: number) {
    const group = Array.from(this.questionGroups.values())[index];
    return group.every(question => {
      if (question.visible) {
        if (question.required_field) {
          const answer = this.previewStore.answers()[question.field_name]?.[0];
          return answer && answer.value !== null;
        } else {
          return true;
        }
      } else {
        return true;
      }
    });
  }

  protected async handleToolbarEvent(event: ToolbarAction) {
    switch (event) {
      case ToolbarAction.NEXT:
      case ToolbarAction.FINISH:
        await this.nextQuestion(this.index());
        break;
      case ToolbarAction.PREVIOUS:
        this.previousQuestion(this.index());
        break;
      case ToolbarAction.CLOSE:
        break;
      default:
        break;
    }
  }

  protected switchPreviewLanguage(event: Event, language: AppQuestionnaireLanguage) {
    event.stopPropagation();
    this.previewStore.language.set(language);
  }
}
