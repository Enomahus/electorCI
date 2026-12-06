import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';

export interface RegistrationRequestDecisionDialogData {
  action: 'approved' | 'rejected';
}

@Component({
  selector: 'app-registration-request-decision-dialog',
  imports: [MatDialogModule, MatButtonModule, ReactiveFormsModule, TranslatePipe],
  templateUrl: './registration-request-decision-dialog.html',
  styleUrl: './registration-request-decision-dialog.scss',
})
export class RegistrationRequestDecisionDialogUi {
  readonly dialogRef = inject(MatDialogRef<RegistrationRequestDecisionDialogUi, string>);
  readonly data = inject<RegistrationRequestDecisionDialogData>(MAT_DIALOG_DATA);

  isRejection = this.data.action === 'rejected';

  comment = new FormControl<string>('', {
    nonNullable: true,
    validators: this.isRejection
      ? [Validators.required, Validators.maxLength(500)]
      : [Validators.maxLength(500)],
  });

  onCancel(): void {
    this.dialogRef.close(undefined);
  }

  onConfirm(): void {
    if (this.comment.invalid) {
      this.comment.markAsTouched();
      return;
    }
    this.dialogRef.close(this.comment.value);
  }
}
