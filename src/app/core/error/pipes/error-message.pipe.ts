import {inject, Pipe, PipeTransform} from '@angular/core';
import {TranslateService} from '@ngx-translate/core';

const FALLBACK_MESSAGE = 'Something went wrong.';

/**
 * Translates an error message key from `getErrorMessageKeys`. Unlike the plain translate pipe it never shows a raw
 * `ERROR.*` key: a missing translation falls back to a readable version of the key, or a generic message.
 */
@Pipe({name: 'errorMessage', pure: false})
export class ErrorMessagePipe implements PipeTransform {
  private translate = inject(TranslateService);

  transform(key: string): string {
    const translated = this.translate.instant(key);
    if (translated !== key || !key.startsWith('ERROR.')) return translated;

    // e.g. ERROR.source.error.sourceRevisionIsAssigned -> "Source revision is assigned."
    const lastSegment = key.split('.').pop() ?? '';
    if (/^[a-z]+[A-Za-z]*$/.test(lastSegment) && /[A-Z]/.test(lastSegment)) {
      const words = lastSegment.replace(/([A-Z])/g, ' $1').toLowerCase();
      return `${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
    }

    const unknown = this.translate.instant('ERROR.unknownError');
    return unknown !== 'ERROR.unknownError' ? unknown : FALLBACK_MESSAGE;
  }
}
