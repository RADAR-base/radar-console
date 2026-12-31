import {Component, ErrorHandler, inject, input, signal} from "@angular/core";
import {AppQuestionnaire} from "../../models/questionnaire";
import {QuestionnaireDetailsComponent} from "../questionnaire-details/questionnaire-details.component";
import {QuestionnaireConfigService} from '../../services/questionnaire-config.service';
import {EntityTableRowComponent} from '../../../../shared/components/entity-table-row/entity-table-row.component';
import {PermissionDirective} from '../../../../../core/auth/directives/show-if-has-role.directive';
import {QuestionnaireActionsComponent} from '../questionnaire-actions/questionnaire-actions.component';
import {TranslatePipe} from '@ngx-translate/core';
import {TagComponent} from '../../../../../shared/components/tag/tag.component';
import {MatSlideToggle, MatSlideToggleChange} from '@angular/material/slide-toggle';
import {MatTooltip} from '@angular/material/tooltip';
import {APP_ROLES} from '../../../../../core/auth/models/auth.model';
import {DetailType} from '../../../../shared/enums/detail-type';
import {QuestionnaireDialogService} from '../../services/questionnaire-dialog.service';
import {DialogMode} from '../../../../shared/enums/dialog';
import {QuestionnaireStore} from '../../services/questionnaire.store';
import {OffsetTimePipe} from '../../../../../shared/pipes/offset-time.pipe';

@Component({
  selector: 'app-questionnaire-table-row',
  templateUrl: './questionnaire-table-row.component.html',
  imports: [
    QuestionnaireDetailsComponent,
    EntityTableRowComponent,
    PermissionDirective,
    QuestionnaireActionsComponent,
    TranslatePipe,
    TagComponent,
    MatSlideToggle,
    MatTooltip,
    // JsonPipe,
    OffsetTimePipe,
  ]
})
export class QuestionnaireTableRowComponent {
  protected readonly ROLES = APP_ROLES;
  protected readonly DetailType = DetailType;

  configService = inject(QuestionnaireConfigService);
  dialogService = inject(QuestionnaireDialogService);
  store = inject(QuestionnaireStore);
  private errorHandler = inject(ErrorHandler);

  entity = input.required<AppQuestionnaire>();
  extensionClass = input<string>();
  gridView = input<boolean>(false);

  updated = signal(false);

  async openDialog() {
    // Inherited questionnaires are read-only here; they become editable once overridden.
    if (this.entity().source === 'inherited') return;
    await this.dialogService.openDialog(DialogMode.EDIT, this.entity());
  }

  async onOverride() {
    const saved = await this.store.override(this.entity());
    if (!saved) this.reportSaveError();
  }

  async onDuplicate() {
    const saved = await this.store.duplicate(this.entity());
    if (!saved) this.reportSaveError();
  }

  protected async onActiveChange($event: MatSlideToggleChange) {
    const saved = await this.store.update({...this.entity(), isActive: $event.checked});
    if (!saved) {
      // entity() did not change, so the [checked] binding will not reset the toggle by itself.
      $event.source.checked = !$event.checked;
      this.reportSaveError();
    }
  }

  // store.error is only displayed inside the dialog; on the list page, show it as a snackbar instead.
  private reportSaveError() {
    this.errorHandler.handleError(this.store.error());
    this.store.error.set(null);
  }
}
