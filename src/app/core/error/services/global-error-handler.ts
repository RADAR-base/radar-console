import {ErrorHandler, inject, Injectable} from '@angular/core';
import {HttpErrorResponse} from '@angular/common/http';
import {MatSnackBar} from "@angular/material/snack-bar";
import {ErrorSnackbarComponent} from "../components/error-snackbar/error-snackbar.component";
import {getErrorMessageKeys} from '../utils/error-message.util';

@Injectable({providedIn: 'root'})
export class GlobalErrorHandler implements ErrorHandler {
  private readonly snackBar = inject(MatSnackBar);

  handleError(error: unknown): void {
    console.error(error);

    if (error instanceof HttpErrorResponse && error.status === 401) return;
    this.snackBar.openFromComponent(ErrorSnackbarComponent, {
      data: getErrorMessageKeys(error),
      horizontalPosition: 'end',
      verticalPosition: 'bottom',
      panelClass: ['rb-error-snackbar'],
    });
  }
}
