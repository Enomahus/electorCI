import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  OnChanges,
  OnInit,
  output,
  signal,
  SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { AbstractControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { filter, take } from 'rxjs';
import { DistrictNode } from '../../../models/district.model';
import { AuthService } from '../../../services/auth/auth.service';
import { PermissionDirective } from '../../../services/auth/permission.directive';
import { BreadcrumbService } from '../../../services/breadcrumb.service';
import { DistrictTreeHelperService } from '../../../services/district-tree-helper.service';
import {
  BasicCitizenModel,
  GetRegistrationRequestResponse,
  RegistrationRequestDocumentModel,
  RegistrationRequestDocumentType,
  RegistrationRequestModel,
  RegistrationStatus,
} from '../../../services/nswag/api-nswag-client';
import { InputDatepickerUi } from '../../../shared/input-datepicker-ui/input-datepicker-ui';
import { LoaderUi } from '../../../shared/loader/loader';
import { SearchOrCreateCitizenUi } from '../../../shared/search-or-create-citizen-ui/search-or-create-citizen-ui';
import { StickyButtonsContainerComponent } from '../../../shared/sticky-buttons-container/sticky-buttons-container.component';
import { UploadMultipleUi } from '../../../shared/upload-multiple-ui/upload-multiple-ui';
import { RegistrationRequestDecisionDialogUi } from '../update-registration-request-ui/registration-request-decision-dialog/registration-request-decision-dialog';
import {
  allGenders,
  allMaritalStatus,
  allPersonTitle,
  allRegistrationDocumentType,
  allRegistrationRequestType,
} from '../../types/enumerations';
import {
  BasicCitizenForm,
  CitizenForm,
  createRegistrationRequestForm,
  createSearchCreateCitizenForm,
  RegistrationRequestForm,
  RegistrationRequestPrefill,
  RequestDocumentsForm,
  RequestForm,
  ResidenceForm,
  SearchCreateCitizenForm,
} from './registration-request-form';

@Component({
  selector: 'app-registration-request-ui',
  imports: [
    TranslatePipe,
    FormsModule,
    ReactiveFormsModule,
    StickyButtonsContainerComponent,
    UploadMultipleUi,
    LoaderUi,
    PermissionDirective,
    InputDatepickerUi,
    SearchOrCreateCitizenUi,
  ],
  templateUrl: './registration-request-ui.html',
  styleUrl: './registration-request-ui.scss',
})
export class RegistrationRequestUi implements OnInit, OnChanges {
  private readonly translateService = inject(TranslateService);
  private readonly store = inject(DistrictTreeHelperService);
  private readonly authService = inject(AuthService);
  private readonly breadcrumbService = inject(BreadcrumbService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly nodes$ = toObservable(this.store.nodesData);

  isSaving = input<boolean>(false);
  isEditMode = input<boolean>(false);
  selectedStatus = input<RegistrationStatus | null>(null);
  registrationRequest = input<GetRegistrationRequestResponse | undefined>(undefined);
  prefill = input<RegistrationRequestPrefill | undefined>(undefined);
  save = output<{
    registrationRequest: RegistrationRequestModel;
    identityDocs: File[];
    residenceCertificates: File[];
    photos: File[];
  }>();
  goBack = output<void>();
  approve = output<void>();
  reject = output<string>();

  isLoading = signal<boolean>(false);
  form = signal<RegistrationRequestForm>(createRegistrationRequestForm());
  fatherSearchCreateForm = createSearchCreateCitizenForm();
  motherSearchCreateForm = createSearchCreateCitizenForm();
  canChangeCitizen = signal<boolean>(true);
  registrationRequestId = signal<string | undefined>(undefined);
  districtSelected = signal<DistrictNode[]>([]);
  selectedDistrictId = signal<number | null>(null);
  masculineGender = allGenders.find((g) => g === 'masculine');
  feminineGender = allGenders.find((g) => g === 'feminine');

  allRegistrationRequestType = allRegistrationRequestType;
  allMaritalStatus = allMaritalStatus;
  allGenders = allGenders;
  allPersonTitle = allPersonTitle;
  allRegistrationDocumentType = allRegistrationDocumentType;

  allRegions = this.store.nodesData;

  selectedRegionId = signal<number | null>(null);
  selectedDepartmentId = signal<number | null>(null);
  selectedMunicipalityId = signal<number | null>(null);
  selectedVotingLocationId = signal<number | null>(null);

  requestForm(): RequestForm {
    return this.form().controls.request;
  }
  citizenForm(): CitizenForm {
    return this.form().controls.citizen;
  }
  requestDocumentsForm(): RequestDocumentsForm {
    return this.form().controls.requestDocuments;
  }
  residenceForm(): ResidenceForm {
    return this.form().controls.residence;
  }

  isSaveDisabled(): boolean {
    return (
      this.form().invalid ||
      this.fatherSearchCreateForm.invalid ||
      this.motherSearchCreateForm.invalid
    );
  }

  allDepartments = computed<DistrictNode[]>(() =>
    this.store.findChildren(this.allRegions(), this.selectedRegionId()),
  );

  allMunicipalities = computed<DistrictNode[]>(() =>
    this.store.findChildren(this.allDepartments(), this.selectedDepartmentId()),
  );

  allVotingLocations = computed<DistrictNode[]>(() =>
    this.store.findChildren(this.allMunicipalities(), this.selectedMunicipalityId()),
  );

  isDepartmentDisabled = computed(() => this.selectedRegionId() == null);
  isMunicipalityDisabled = computed(() => this.selectedDepartmentId() == null);
  isVotingLocationDisabled = computed(() => this.selectedMunicipalityId() == null);

  // The requester can only edit their own request, and only while it is still "toBeProcessed".
  // An agent/admin reviewing someone else's request only gets approve/reject, never edit access.
  isOwnRequest = computed(
    () => this.registrationRequest()?.authorId === this.authService.getCurrentUserId(),
  );
  canEditRequest = computed(() => this.selectedStatus() === 'toBeProcessed' && this.isOwnRequest());
  isReadOnlyReview = computed(() => this.isEditMode() && !this.canEditRequest());

  constructor() {
    // With reactive forms, the disabled state must live on the FormControl, not on a [disabled] binding.
    effect(() => {
      if (this.isReadOnlyReview()) return;
      const residence = this.residenceForm().controls;
      this.setControlDisabled(residence.departmentId, this.isDepartmentDisabled());
      this.setControlDisabled(residence.municipalityId, this.isMunicipalityDisabled());
      this.setControlDisabled(residence.vottingLocationId, this.isVotingLocationDisabled());
    });

    // Review mode (agent/admin, or an elector's already-processed request): the form only
    // ever needs to go from its default enabled state to read-only, never back.
    effect(() => {
      if (!this.isReadOnlyReview()) return;
      this.form().disable({ emitEvent: false });
      this.fatherSearchCreateForm.disable({ emitEvent: false });
      this.motherSearchCreateForm.disable({ emitEvent: false });
    });
  }

  private setControlDisabled(control: AbstractControl, disabled: boolean): void {
    if (disabled === control.disabled) return;
    if (disabled) {
      control.disable();
    } else {
      control.enable();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['citizenId'] && changes['citizenId'].currentValue !== undefined) {
      this.canChangeCitizen.set(false);
      this.fatherSearchCreateForm.controls.citizenId.setValue(changes['citizenId'].currentValue);
      this.fatherSearchCreateForm.controls.citizenId.disable();
      this.motherSearchCreateForm.controls.citizenId.setValue(changes['citizenId'].currentValue);
      this.motherSearchCreateForm.controls.citizenId.disable();
    }
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.params['id'];
    if (idParam) {
      this.registrationRequestId.set(idParam as string);
    }
    this.setBreadcrums();
    this.applyPrefill();

    this.syncParentSearchCreateForm(
      this.fatherSearchCreateForm,
      this.citizenForm().controls.fatherId,
    );
    this.syncParentSearchCreateForm(
      this.motherSearchCreateForm,
      this.citizenForm().controls.motherId,
    );

    this.applyExistingRegistrationRequest();
  }

  /**
   * Keeps citizenForm().fatherId/motherId in sync with the father/mother search-or-create form:
   * - a successful search sets the parent id
   * - switching to creation mode clears the id and relaxes its required validator,
   *   since the parent will be sent as newFather/newMother instead.
   */
  private syncParentSearchCreateForm(
    searchCreateForm: SearchCreateCitizenForm,
    parentIdControl: CitizenForm['controls']['fatherId'],
  ): void {
    searchCreateForm.controls.citizenId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((citizenId) => parentIdControl.setValue(citizenId));

    searchCreateForm.controls.isNewCitizen.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((isNewCitizen) => {
        if (isNewCitizen) {
          parentIdControl.clearValidators();
          parentIdControl.setValue(undefined);
        } else {
          parentIdControl.setValidators(Validators.required);
          parentIdControl.setValue(searchCreateForm.controls.citizenId.value);
        }
        parentIdControl.updateValueAndValidity();
      });
  }

  private applyPrefill(): void {
    if (this.isEditMode()) return;

    const prefill = this.prefill();
    if (!prefill) return;

    if (prefill.citizen) {
      this.citizenForm().patchValue(prefill.citizen);
    }

    if (prefill.requestType) {
      this.requestForm().controls.requestType.setValue(prefill.requestType);
    }

    if (prefill.districtId) {
      this.nodes$
        .pipe(
          filter((nodes) => nodes.length > 0),
          take(1),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe(() => this.initializeResidenceFromDistrict(prefill.districtId!));
    }
  }

  private applyExistingRegistrationRequest(): void {
    if (!this.isEditMode()) return;

    const registrationRequest = this.registrationRequest();
    if (!registrationRequest) return;

    this.form().controls.id.setValue(registrationRequest.id);

    this.requestForm().patchValue({
      requestType: registrationRequest.requestType,
      comment: registrationRequest.comment,
    });

    const citizen = registrationRequest.citizen;
    if (citizen) {
      this.citizenForm().patchValue({
        ...citizen,
        birthDate: citizen.birthDate ? new Date(citizen.birthDate) : undefined,
      });

      this.applyExistingParent(this.fatherSearchCreateForm, citizen.fatherId);
      this.applyExistingParent(this.motherSearchCreateForm, citizen.motherId);
    }

    this.applyExistingDocuments(registrationRequest.requestDocuments ?? []);

    if (registrationRequest.districtId) {
      this.nodes$
        .pipe(
          filter((nodes) => nodes.length > 0),
          take(1),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe(() => this.initializeResidenceFromDistrict(registrationRequest.districtId!));
    }
  }

  // The sync set up in syncParentSearchCreateForm() picks this up and mirrors it onto
  // citizenForm().fatherId/motherId, so there is nothing else to patch here.
  private applyExistingParent(
    searchCreateForm: SearchCreateCitizenForm,
    citizenId: string | undefined,
  ): void {
    if (!citizenId) return;
    searchCreateForm.controls.isNewCitizen.setValue(false);
    searchCreateForm.controls.citizenId.setValue(citizenId);
  }

  private applyExistingDocuments(documents: RegistrationRequestDocumentModel[]): void {
    const idsByType = (type: RegistrationRequestDocumentType): string[] =>
      documents
        .filter((document) => document.documentType === type && document.documentId)
        .map((document) => document.documentId!);

    this.requestDocumentsForm().patchValue({
      identityDocAttachments: {
        distantFileIds: idsByType('identityDocumentOrNationalCertificate'),
      },
      residenceCertificateAttachments: {
        distantFileIds: idsByType('residenceCertificate'),
      },
      photoAttachments: {
        distantFileIds: idsByType('passportPhoto'),
      },
    });
  }

  onRegionChange(regionId: number | null): void {
    this.selectedRegionId.set(regionId);
    this.onSelectDistrcit(regionId!);
    this.selectedDepartmentId.set(null);
    this.selectedMunicipalityId.set(null);
  }
  onDepartmentChange(departmentId: number | null): void {
    this.selectedDepartmentId.set(departmentId);
    this.onSelectDistrcit(departmentId!);
    this.selectedMunicipalityId.set(null);
  }

  onMunicipalityChange(municipalityId: number | null): void {
    this.selectedMunicipalityId.set(municipalityId);
    this.onSelectDistrcit(municipalityId!);
  }

  onVotingLocationChange(votingLocationId: number | null): void {
    this.selectedVotingLocationId.set(votingLocationId);
    this.onSelectDistrcit(votingLocationId!);
  }

  onSelectDistrcit(id: number): void {
    this.selectedDistrictId.set(id);
    let node = this.store.findNode(id);
    if (node) this.districtSelected.set([node]);
    this.form().controls.request.controls.districtId.setValue(id);
  }

  // Le districtId pré-rempli ne pointe qu'un niveau (le plus précis choisi à l'inscription) : on
  // remonte l'arbre via parentId pour déduire région/département/sous-préfecture/commune/lieu de vote.
  private initializeResidenceFromDistrict(districtId: number): void {
    this.onSelectDistrcit(districtId);

    let node = this.store.findNode(districtId);
    while (node) {
      switch (node.level) {
        case 'region':
          this.selectedRegionId.set(node.id);
          this.residenceForm().controls.regionId.setValue(node.id);
          break;
        case 'department':
          this.selectedDepartmentId.set(node.id);
          this.residenceForm().controls.departmentId.setValue(node.id);
          break;
        case 'municipality':
          this.selectedMunicipalityId.set(node.id);
          this.residenceForm().controls.municipalityId.setValue(node.id);
          break;
        case 'votingLocation':
          this.selectedVotingLocationId.set(node.id);
          this.residenceForm().controls.vottingLocationId.setValue(node.id);
          break;
      }
      node = node.parentId ? this.store.findNode(node.parentId) : undefined;
    }
  }

  protected parseDistrictId(event: Event): number | null {
    const value = (event.target as HTMLSelectElement).value;
    return value ? Number(value) : null;
  }

  debugFormValue(): string {
    return JSON.stringify(
      this.form().value,
      (_key, value) =>
        value instanceof File ? { name: value.name, size: value.size, type: value.type } : value,
      2,
    );
  }

  private toBasicCitizenModel(form: BasicCitizenForm): BasicCitizenModel {
    const value = form.getRawValue();
    return {
      ...value,
      birthDate: value.birthDate ? value.birthDate.toISOString() : undefined,
    };
  }

  private getRegistrationRequestModel(): RegistrationRequestModel {
    const formValue = this.form().getRawValue();
    const { id, request, citizen, requestDocuments } = formValue;

    const fatherIsNew = this.fatherSearchCreateForm.controls.isNewCitizen.value;
    const motherIsNew = this.motherSearchCreateForm.controls.isNewCitizen.value;

    return {
      id,
      districtId: request?.districtId,
      requestType: request?.requestType,
      comment: request?.comment,
      citizen: citizen
        ? {
            ...citizen,
            birthDate: citizen.birthDate ? citizen.birthDate.toISOString() : undefined,
            fatherId: fatherIsNew ? undefined : citizen.fatherId,
            newFather: fatherIsNew
              ? this.toBasicCitizenModel(this.fatherSearchCreateForm.controls.newCitizen)
              : undefined,
            motherId: motherIsNew ? undefined : citizen.motherId,
            newMother: motherIsNew
              ? this.toBasicCitizenModel(this.motherSearchCreateForm.controls.newCitizen)
              : undefined,
          }
        : undefined,
      identityDocumentIds: requestDocuments.identityDocAttachments?.distantFileIds,
      residenceCertificateIds: requestDocuments.residenceCertificateAttachments?.distantFileIds,
      photoIds: requestDocuments.photoAttachments?.distantFileIds,
    };
  }

  onSave(): void {
    const isInvalid =
      this.form().invalid ||
      this.fatherSearchCreateForm.invalid ||
      this.motherSearchCreateForm.invalid;
    if (isInvalid) {
      this.form().markAllAsTouched();
      this.fatherSearchCreateForm.markAllAsTouched();
      this.motherSearchCreateForm.markAllAsTouched();
      return;
    }

    const registrationRequest = this.getRegistrationRequestModel();
    const identityDocAttachments =
      this.form().value.requestDocuments?.identityDocAttachments?.localFiles ?? [];
    const residenceCertificateAttachments =
      this.form().value.requestDocuments?.residenceCertificateAttachments?.localFiles ?? [];
    const photoAttachments = this.form().value.requestDocuments?.photoAttachments?.localFiles ?? [];

    this.save.emit({
      registrationRequest,
      identityDocs: identityDocAttachments,
      residenceCertificates: residenceCertificateAttachments,
      photos: photoAttachments,
    });
  }

  cancel(): void {
    this.goBack.emit();
  }

  onApproveClick(): void {
    this.dialog
      .open(RegistrationRequestDecisionDialogUi, { width: '480px', data: { action: 'approved' } })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed === undefined) return;
        this.approve.emit();
      });
  }

  onRejectClick(): void {
    this.dialog
      .open(RegistrationRequestDecisionDialogUi, { width: '480px', data: { action: 'rejected' } })
      .afterClosed()
      .subscribe((comment) => {
        if (comment === undefined) return;
        this.reject.emit(comment);
      });
  }

  setBreadcrums(): void {
    this.authService.getPermissions().subscribe((permissions) => {
      let label = '';
      let targetRoute = '/home';

      if (permissions.includes('accessRegistrationRequestsForAdminPage')) {
        targetRoute = '/registration-requests-for-admin';
      } else if (permissions.includes('accessRegistrationRequestsForManagementPage')) {
        targetRoute = '/registration-requests-for-management';
      } else if (permissions.includes('accessRegistrationRequestsPage')) {
        targetRoute = '/registration-requests';
      }

      if (permissions.some((p) => p === 'getRegistrationRequestForAdmin')) {
        label = this.translateService.instant('breadcrumb.registrationRequestsForAdmin');
      } else if (permissions.some((p) => p === 'getRegistrationRequestForManagement')) {
        label = this.translateService.instant('breadcrumb.registrationRequestsForManagement');
      } else if (permissions.some((p) => p === 'createRegistrationRequest')) {
        label = this.translateService.instant('breadcrumb.registrationRequests');
      }

      this.breadcrumbService.setBreadcrumbs([
        {
          label: label,
          url: targetRoute,
        },
        {
          label: this.isEditMode()
            ? (this.registrationRequest()?.reference ?? '')
            : this.translateService.instant('breadcrumb.registrationRequestAdd'),
        },
      ]);
    });
  }
}
