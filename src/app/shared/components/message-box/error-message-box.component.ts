import {Component, computed, input} from '@angular/core';
import {getErrorMessageKeys} from '../../../core/error/utils/error-message.util';
import {ErrorMessagePipe} from '../../../core/error/pipes/error-message.pipe';

@Component({
  selector: 'app-error-message-box',
  templateUrl: './error-message-box.component.html',
  imports: [ErrorMessagePipe],
})
export class ErrorMessageBoxComponent {
  /** When set, the box shows a readable, translated message for this error instead of its projected content. */
  readonly error = input<unknown>();

  protected readonly messageKeys = computed(() => {
    const error = this.error();
    return error ? getErrorMessageKeys(error) : [];
  });
}
