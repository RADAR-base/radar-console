import {HttpErrorResponse} from '@angular/common/http';

const MANAGEMENT_PORTAL_ERROR_HEADER = 'x-managementportalapp-error';
const MANAGEMENT_PORTAL_PARAMS_HEADER = 'x-managementportalapp-params';

/**
 * Turns an error into translation keys (or already readable server messages) describing it.
 * Feed the result through the `errorMessage` pipe to show it to the user.
 */
export function getErrorMessageKeys(error: unknown): string[] {
  const keys = error instanceof HttpErrorResponse
    ? getServerErrorMessageKeys(error)
    : [getClientErrorMessage(error)];
  const filtered = keys.filter(Boolean) as string[];
  return filtered.length ? filtered : ['ERROR.unknownError'];
}

function getClientErrorMessage(error: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'ERROR.noInternet';
  }
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 150 ? `${message.slice(0, 150)} ...` : message;
}

function getServerErrorMessageKeys(error: HttpErrorResponse): (string | undefined)[] {
  switch (error.status) {
    case 0:
    case 503:
    case 504:
      return ['ERROR.unknownError', 'ERROR.serverDown', 'ERROR.contactSupport'];
    case 440:
      return ['ERROR.sessionExpired'];
    case 403:
      return [error.error?.message, error.error?.description, '403'];
    default:
      return [getCustomErrorMessageKey(error)];
  }
}

function getCustomErrorMessageKey(error: HttpErrorResponse): string {
  // Management Portal reports some failures only through headers, e.g. error.sourceRevisionIsAssigned + source.
  const managementPortalError = error.headers.get(MANAGEMENT_PORTAL_ERROR_HEADER);
  const managementPortalParams = error.headers.get(MANAGEMENT_PORTAL_PARAMS_HEADER);
  if (managementPortalError && managementPortalParams) {
    return `ERROR.${managementPortalParams}.${managementPortalError}`;
  }

  const body = error.error;
  const detail =
    body?.error ||
    body?.message ||
    body?.error_description ||
    body?.statusText ||
    error.message ||
    (typeof body === 'string' ? body : undefined);

  return detail ? `ERROR.${detail}` : 'ERROR.unknownError';
}
