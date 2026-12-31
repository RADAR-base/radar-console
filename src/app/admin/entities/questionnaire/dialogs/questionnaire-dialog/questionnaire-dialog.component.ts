import {
  Component,
  computed,
  effect,
  inject,
  OnInit, AfterViewInit,
  signal,
  untracked
} from '@angular/core';
import {MAT_DIALOG_DATA, MatDialogContent, MatDialogRef, MatDialogTitle} from '@angular/material/dialog';

import {TranslatePipe} from "@ngx-translate/core";
import {DialogMode} from "../../../../shared/enums/dialog";
import {QuestionnaireConfigService} from "../../services/questionnaire-config.service";
import {AppQuestionnaire} from "../../models/questionnaire";
import {ErrorMessageBoxComponent} from '../../../../../shared/components/message-box/error-message-box.component';
import {
  MatTab,
  MatTabContent,
  MatTabGroup,
  MatTabLabel,
} from '@angular/material/tabs';
import {QuestionnaireGeneralComponent} from './tabs/questionnaire-general/questionnaire-general.component';
import {QuestionnaireQuestionsComponent} from './tabs/questionnaire-questions/questionnaire-questions.component';
import {
  QuestionnaireSchedulingComponent
} from './tabs/questionnaire-scheduling/questionnaire-scheduling.component';
import {
  QuestionnaireNotificationsComponent
} from './tabs/questionnaire-notifications/questionnaire-notifications.component';
import {
  QuestionnaireInterventionFlowComponent
} from './tabs/questionnaire-intervention-flow/questionnaire-intervention-flow.component';
import {
  QuestionnaireJsonEditorComponent
} from './tabs/questionnaire-json-editor/questionnaire-json-editor.component';
import {
  QuestionnaireCustomMessagesComponent
} from './tabs/questionnaire-custom-messages/questionnaire-custom-messages.component';
import {QuestionnairePreviewComponent} from './tabs/questionnaire-preview/questionnaire-preview.component';
import {
  QuestionnaireTranslationComponent
} from './tabs/questionnaire-translation/questionnaire-translation.component';
import {MatIcon} from '@angular/material/icon';
import {MatTooltip} from '@angular/material/tooltip';
import {MatButton} from '@angular/material/button';
import {MatProgressSpinner} from '@angular/material/progress-spinner';
import {animateDialogIn, animateDialogOut} from '../../../../shared/utils/dialog.util';
import {countMissingTranslations, QuestionnaireStore} from '../../services/questionnaire.store';

/** The questionnaire being edited, as restored after an unexpected close (e.g. session expiry). */
export type QuestionnaireForm = AppQuestionnaire;

export interface StoredQuestionnaireDialog {
  mode: DialogMode;
  entity?: AppQuestionnaire;
  model: QuestionnaireForm;
}

const RESTORED = '<restored>';

/** Fields that change without the user editing anything: validity flags and UI helpers. */
const NON_CONTENT_KEYS = new Set([
  'isValid', 'isGeneralTabValid', 'isSchedulingTabValid', 'isCustomMessagesTabValid',
  'isNotificationsTabValid', 'isQuestionsTabValid', 'isTranslationsTabValid', 'search', 'visible', 'source',
]);

/**
 * A comparable form of a questionnaire's content: tabs fill in empty defaults ('' texts, empty
 * objects) and validity flags as they open, which shouldn't count as changes.
 */
function contentKey(value: unknown): string {
  const clean = (v: unknown): unknown => {
    // Empty values and unset flags (false) look the same as missing ones.
    if (v === null || v === undefined || v === '' || v === false) return undefined;
    if (Array.isArray(v)) {
      const items = v.map(clean).filter(item => item !== undefined);
      return items.length ? items : undefined;
    }
    if (typeof v === 'object' && !(v instanceof Date)) {
      const entries = Object.entries(v as Record<string, unknown>)
        .filter(([key]) => !NON_CONTENT_KEYS.has(key))
        .map(([key, item]) => [key, clean(item)] as const)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b));
      return entries.length ? Object.fromEntries(entries) : undefined;
    }
    return v;
  };
  return JSON.stringify(clean(value) ?? null);
}

@Component({
  selector: 'app-questionnaire-dialog',
  templateUrl: './questionnaire-dialog.component.html',
  imports: [
    TranslatePipe,
    MatDialogContent,
    ErrorMessageBoxComponent,
    MatTabGroup,
    MatTab,
    MatTabLabel,
    MatTabContent,
    QuestionnaireGeneralComponent,
    QuestionnaireQuestionsComponent,
    QuestionnaireSchedulingComponent,
    QuestionnaireNotificationsComponent,
    QuestionnaireInterventionFlowComponent,
    QuestionnaireJsonEditorComponent,
    QuestionnaireCustomMessagesComponent,
    QuestionnairePreviewComponent,
    QuestionnaireTranslationComponent,
    MatIcon,
    MatTooltip,
    MatButton,
    MatProgressSpinner,
    MatDialogTitle,
  ]
})
export class QuestionnaireDialogComponent implements OnInit, AfterViewInit {
  protected readonly DialogMode = DialogMode;

  protected store = inject(QuestionnaireStore);
  private configService = inject(QuestionnaireConfigService);
  private dialogRef = inject(MatDialogRef<QuestionnaireDialogComponent>);


  protected dialogData = inject(MAT_DIALOG_DATA) as {
    id: string;
    mode: DialogMode;
    entity?: AppQuestionnaire;
    restoredModel?: QuestionnaireForm;
  };

  protected readonly isLoading = this.store.loading;

  /**
   * Content to compare against for unsaved changes: the original questionnaire when editing, the empty
   * form once the tabs have filled in their defaults when adding, and nothing for a restored dialog
   * (which always has unsaved changes).
   */
  private readonly baseline = signal<string | null>(
    this.dialogData.restoredModel ? RESTORED : this.dialogData.entity ? contentKey(this.dialogData.entity) : null
  );
  protected readonly hasChanges = computed(() => {
    const baseline = this.baseline();
    return baseline !== null && contentKey(this.store.selected()) !== baseline;
  });
  /** Set after Cancel with unsaved changes; the next Cancel discards them. */
  protected readonly confirmingDiscard = signal(false);

  constructor() {
    // Keep the edits so the list page can reopen the dialog after an unexpected close (e.g. session expiry).
    effect(() => {
      const model = this.store.selected();
      if (!model || this.dialogData.mode === DialogMode.DELETE) return;
      if (untracked(this.baseline) === null) {
        this.baseline.set(contentKey(model));
        return;
      }
      if (this.hasChanges()) {
        this.configService.setDialogState({mode: this.dialogData.mode, entity: this.dialogData.entity, model});
      } else {
        this.configService.clearDialogState();
      }
    });
  }

  ngOnInit() {
    this.store.selected.set(this.dialogData.restoredModel ?? this.dialogData.entity ?? null);
  }


  ngAfterViewInit() {
    animateDialogIn(this.dialogData.id);
  }

  protected readonly missingTranslations = computed(() => {
    const entity = this.store.selected();
    return entity ? countMissingTranslations(entity) : 0;
  });
  /** Set after a save attempt with missing translations; the next save click confirms. */
  protected readonly confirmingMissingTranslations = signal(false);
  protected readonly showMissingTranslationsWarning = computed(() =>
    this.confirmingMissingTranslations() && this.missingTranslations() > 0
  );

  protected async save(): Promise<void> {
    const entity = this.store.selected();
    if (entity) {
      if (this.missingTranslations() > 0 && !this.confirmingMissingTranslations()) {
        this.confirmingMissingTranslations.set(true);
        return;
      }
      this.confirmingMissingTranslations.set(false);

      const saved = this.dialogData.mode === DialogMode.ADD
        ? await this.store.add(entity)
        : await this.store.update(entity);
      if (!saved) return;
    }

    this.configService.clearDialogState();
    this.dialogRef.close();
  }

  protected async delete(): Promise<void> {
    const deleted = await this.store.delete(this.dialogData.entity!);
    if (!deleted) return;

    this.configService.clearDialogState();
    this.dialogRef.close();
  }

  close() {
    if (this.dialogData.mode !== DialogMode.DELETE && this.hasChanges() && !this.confirmingDiscard()) {
      this.confirmingDiscard.set(true);
      return;
    }
    this.configService.clearDialogState();
    animateDialogOut(this.dialogData.id, this.dialogRef);
  }

}
