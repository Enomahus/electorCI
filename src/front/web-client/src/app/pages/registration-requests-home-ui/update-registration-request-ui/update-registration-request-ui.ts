import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { RegistrationRequestsApiService } from '../../../services/api/registration-requests.api.service';
import {
  FileParameter,
  GetRegistrationRequestResponse,
  RegistrationRequestModel,
  RegistrationStatus,
} from '../../../services/nswag/api-nswag-client';
import { LoaderUi } from '../../../shared/loader/loader';
import { getFileParametersAsync } from '../../../shared/upload-multiple-ui/file-upload-helper';
import { RegistrationRequestUi } from '../registration-request-ui/registration-request-ui';

@Component({
  selector: 'app-update-registration-request-ui',
  imports: [RegistrationRequestUi, TranslatePipe, LoaderUi],
  templateUrl: './update-registration-request-ui.html',
  styleUrl: './update-registration-request-ui.scss',
})
export class UpdateRegistrationRequestUi implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly registrationRequestService = inject(RegistrationRequestsApiService);
  private readonly translateService = inject(TranslateService);

  isLoading = signal(true);
  isSaving = signal(false);
  hasError = signal(false);
  registrationRequest = signal<GetRegistrationRequestResponse | undefined>(undefined);

  ngOnInit(): void {
    const id = this.route.snapshot.params['id'] as string;

    this.registrationRequestService.getRegistrationRequest(id).subscribe({
      next: (result) => {
        this.registrationRequest.set(result.data);
        this.isLoading.set(false);
      },
      error: () => {
        this.hasError.set(true);
        this.isLoading.set(false);
      },
    });
  }

  async saveUpdatedRequest(event: {
    registrationRequest: RegistrationRequestModel;
    identityDocs: File[];
    residenceCertificates: File[];
    photos: File[];
  }): Promise<void> {
    const id = this.registrationRequest()?.id;
    if (!id) return;

    this.isSaving.set(true);
    const { identityDocs, residenceCertificates, photos } = await this.mapAttachments(event);

    this.registrationRequestService
      .updateRegistrationRequest(
        id,
        event.registrationRequest,
        identityDocs,
        residenceCertificates,
        photos,
        {
          successMessage: this.translateService.instant('registrationRequest.updateSuccessMsg'),
          errorMessage: this.translateService.instant('registrationRequest.updateErrorMsg'),
        },
      )
      .subscribe({
        next: () => this.goBack(),
        error: () => this.isSaving.set(false),
      });
  }

  onApprove(): void {
    this.triggerAction('approved');
  }

  onReject(comment: string): void {
    this.triggerAction('rejected', comment);
  }

  goBack(): void {
    this.router.navigate(['..'], { relativeTo: this.route });
  }

  private triggerAction(newStatus: RegistrationStatus, comment?: string): void {
    const id = this.registrationRequest()?.id;
    if (!id) return;

    this.isSaving.set(true);
    const isApproval = newStatus === 'approved';

    this.registrationRequestService
      .tirggerActionOnRegistrationRequest(
        id,
        { requestId: id, newStatus, comment },
        {
          successMessage: this.translateService.instant(
            isApproval
              ? 'registrationRequest.approveSuccessMsg'
              : 'registrationRequest.rejectSuccessMsg',
          ),
          errorMessage: this.translateService.instant(
            isApproval
              ? 'registrationRequest.approveErrorMsg'
              : 'registrationRequest.rejectErrorMsg',
          ),
        },
      )
      .subscribe({
        next: () => this.goBack(),
        error: () => this.isSaving.set(false),
      });
  }

  private async mapAttachments(event: {
    identityDocs: File[];
    residenceCertificates: File[];
    photos: File[];
  }): Promise<{
    identityDocs: FileParameter[];
    residenceCertificates: FileParameter[];
    photos: FileParameter[];
  }> {
    const identityDocs = await getFileParametersAsync(event.identityDocs);
    const residenceCertificates = await getFileParametersAsync(event.residenceCertificates);
    const photos = await getFileParametersAsync(event.photos);

    return { identityDocs, residenceCertificates, photos };
  }
}
