import {AsyncPipe, DatePipe, NgOptimizedImage} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {
  Application,
  ApplicationVersion,
  ApplicationVersionResource,
  HelmChartType,
  PatchApplicationRequest,
  VersioningStrategy,
} from '@distr-sh/distr-sdk';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faArchive, faBox, faChevronDown, faPlus, faTrash} from '@fortawesome/free-solid-svg-icons';
import {
  catchError,
  combineLatestWith,
  distinctUntilChanged,
  EMPTY,
  filter,
  firstValueFrom,
  lastValueFrom,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import {WEBSITE_URL} from '../../constants';
import {isArchived} from '../../util/dates';
import {getFormDisplayedError} from '../../util/errors';
import {disableControlsWithoutEvent, enableControlsWithoutEvent} from '../../util/forms';
import {SecureImagePipe} from '../../util/secureImage';
import {SelectableVersioningStrategy, sortApplicationVersions, versioningStrategyLabel} from '../../util/versions';
import {AlertComponent} from '../components/alert/alert.component';
import {AvatarComponent} from '../components/avatar.component';
import {BadgeSelectComponent} from '../components/badge-select/badge-select.component';
import {EditorComponent} from '../components/editor.component';
import {InlineEditComponent} from '../components/inline-edit.component';
import {PageComponent} from '../components/page.component';
import {PlanFeatureHintComponent} from '../components/plan-feature-hint.component';
import {TitleImagePickerComponent} from '../components/title-image-picker/title-image-picker.component';
import {UuidComponent} from '../components/uuid';
import {AutotrimDirective} from '../directives/autotrim.directive';
import {ClickableRowDirective} from '../directives/clickable-row.directive';
import {InnerMarkdownDirective} from '../directives/inner-markdown.directive';
import {ApplicationsService} from '../services/applications.service';
import {AuthService} from '../services/auth.service';
import {FeatureFlagService} from '../services/feature-flag.service';
import {ImageUploadService} from '../services/image-upload.service';
import {DialogRef, OverlayService} from '../services/overlay.service';
import {ToastService} from '../services/toast.service';
import {upgradePlan} from '../types/feature-lock';
import {
  AllowAutomaticUpdates,
  allowAutomaticUpdatesSelectOptions,
  versioningStrategySelectOptions,
} from './application-display';
import {
  ApplicationVersionDetail,
  ApplicationVersionDetailModalComponent,
} from './application-version-detail-modal.component';

@Component({
  selector: 'app-application-detail',
  imports: [
    ReactiveFormsModule,
    AsyncPipe,
    FaIconComponent,
    NgOptimizedImage,
    UuidComponent,
    AutotrimDirective,
    ClickableRowDirective,
    DatePipe,
    EditorComponent,
    InlineEditComponent,
    SecureImagePipe,
    ApplicationVersionDetailModalComponent,
    InnerMarkdownDirective,
    PageComponent,
    BadgeSelectComponent,
    PlanFeatureHintComponent,
    AvatarComponent,
    TitleImagePickerComponent,
    AlertComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './application-detail.component.html',
})
export class ApplicationDetailComponent implements OnInit, OnDestroy {
  private readonly destroyed$ = new Subject<void>();
  private readonly toast = inject(ToastService);
  private readonly overlay = inject(OverlayService);
  private readonly imageUploadService = inject(ImageUploadService);
  private readonly applicationService = inject(ApplicationsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  filterForm = new FormGroup({
    showArchived: new FormControl<boolean>(false),
  });
  readonly application$: Observable<Application | undefined> = this.route.paramMap.pipe(
    map((params) => params.get('applicationId')?.trim()),
    distinctUntilChanged(),
    tap(() => {
      this.newVersionForm.reset();
      this.newVersionFormLoading.set(false);
    }),
    switchMap((id) => (id ? this.applicationService.watch(id).pipe(catchError(() => of(undefined))) : of(undefined))),
    tap((app) => {
      if (app) {
        this.enableTypeSpecificGroups(app);
      }
    }),
    shareReplay({bufferSize: 1, refCount: true})
  );
  readonly visibleVersions$ = this.application$.pipe(
    combineLatestWith(this.filterForm.valueChanges.pipe(startWith({showArchived: false}))),
    map(([app, filter]) => {
      if (!app) {
        return undefined;
      }
      const versions = (app.versions ?? []).filter((av) => filter.showArchived || !isArchived(av));
      return sortApplicationVersions(app.versioningStrategy, versions, app.versions ?? []);
    })
  );

  protected selectedVersionIds = signal(new Set<string>());

  newVersionForm = new FormGroup(
    {
      versionName: new FormControl('', Validators.required),
      linkTemplate: new FormControl(''),
      kubernetes: new FormGroup(
        {
          chartType: new FormControl<HelmChartType>('repository', {
            nonNullable: true,
            validators: Validators.required,
          }),
          chartName: new FormControl('', Validators.required),
          chartUrl: new FormControl('', Validators.required),
          chartVersion: new FormControl('', Validators.required),
          baseValues: new FormControl(''),
          template: new FormControl(''),
        },
        (v) => {
          if (v.value.chartType === 'oci' && v.value.chartUrl && !/^oci:\/\/.+/.test(v.value.chartUrl)) {
            return {chartUrlOci: true};
          }
          if (v.value.chartType === 'repository' && v.value.chartUrl && !/^https:\/\/.+/.test(v.value.chartUrl)) {
            return {chartUrlHttps: true};
          }
          return null;
        }
      ),
      docker: new FormGroup({
        compose: new FormControl(''),
        template: new FormControl(''),
      }),
      formConfiguration: new FormControl(''),
      formTemplate: new FormControl(''),
      resources: new FormArray<
        FormGroup<{
          name: FormControl<string>;
          content: FormControl<string>;
          visibleToCustomers: FormControl<boolean>;
        }>
      >([]),
    },
    (v) => {
      const hasConfiguration = !!v.value.formConfiguration?.trim();
      const hasTemplate = !!v.value.formTemplate?.trim();
      if (hasConfiguration === hasTemplate) {
        return null;
      }
      return hasConfiguration ? {formTemplateMissing: true} : {formConfigurationMissing: true};
    }
  );
  newVersionFormLoading = signal(false);
  protected readonly configurationFormsDocsUrl = `${WEBSITE_URL}/docs/controllers/configuration-forms/`;

  protected readonly versionDetail = signal<ApplicationVersionDetail | undefined>(undefined);
  protected readonly versionDetailsModal = viewChild.required<TemplateRef<unknown>>('versionDetailsModal');
  private versionDetailsModalRef?: DialogRef;

  protected readonly faChevronDown = faChevronDown;
  protected readonly faTrash = faTrash;
  protected readonly faArchive = faArchive;
  protected readonly faBox = faBox;
  protected readonly faPlus = faPlus;
  protected readonly resourcePreviewIndices = signal(new Set<number>());
  protected readonly isArchived = isArchived;
  readonly isVersionFormExpanded = signal(false);

  ngOnInit() {
    this.newVersionForm.controls.kubernetes.controls.chartType.valueChanges
      .pipe(takeUntil(this.destroyed$))
      .subscribe((type) => {
        if (type === 'repository') {
          this.newVersionForm.controls.kubernetes.controls.chartName.enable();
        } else {
          this.newVersionForm.controls.kubernetes.controls.chartName.disable();
        }
      });
  }

  ngOnDestroy() {
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  protected readonly savingApplicationName = signal(false);
  protected readonly savingVersionId = signal<string | undefined>(undefined);
  protected readonly savingVersioning = signal(false);
  protected readonly isAutoUpdatesEnabled = inject(FeatureFlagService).isAutoUpdatesEnabled;
  protected readonly autoUpdatesPlan = upgradePlan({requiresAnyOf: ['auto_updates']});

  private readonly application = toSignal(this.application$);
  private readonly visibleVersions = toSignal(this.visibleVersions$);

  /** Only the selected versions the table shows, so that a bulk action never touches a row hidden by the filter. */
  protected readonly selectedVersions = computed(() =>
    (this.visibleVersions() ?? []).filter((version) => version.id && this.selectedVersionIds().has(version.id))
  );
  protected readonly isAllVersionsSelected = computed(() => {
    const visibleCount = this.visibleVersions()?.length ?? 0;
    return visibleCount > 0 && this.selectedVersions().length === visibleCount;
  });

  protected readonly isChartNameColumnVisible = computed(
    () => this.application()?.versions?.some((version) => !!version.chartName) ?? false
  );
  protected readonly versionColumnCount = computed(() => {
    if (this.application()?.type !== 'kubernetes') {
      return 4;
    }
    return this.isChartNameColumnVisible() ? 7 : 6;
  });

  protected readonly versioningStrategy = computed(() => this.application()?.versioningStrategy ?? 'legacy');
  protected readonly versioningStrategyLabel = computed(() => versioningStrategyLabel(this.versioningStrategy()));
  protected readonly versioningStrategyOptions = computed(() =>
    versioningStrategySelectOptions(this.versioningStrategy())
  );
  protected readonly allowAutomaticUpdatesOptions = allowAutomaticUpdatesSelectOptions;
  protected readonly autoUpdatesLocked = computed(
    () => !this.isAutoUpdatesEnabled() || this.versioningStrategy() === 'legacy'
  );
  protected readonly allowAutomaticUpdatesValue = computed<AllowAutomaticUpdates>(() =>
    this.application()?.allowAutomaticUpdates ? 'allowed' : 'disallowed'
  );
  protected updateVersioningStrategy(versioningStrategy: VersioningStrategy): void {
    this.patchVersioning({versioningStrategy: versioningStrategy as SelectableVersioningStrategy});
  }

  protected updateAllowAutomaticUpdates(value: AllowAutomaticUpdates): void {
    this.patchVersioning({allowAutomaticUpdates: value === 'allowed'});
  }

  private async patchVersioning(patch: PatchApplicationRequest): Promise<void> {
    const application = this.application();
    if (!application) {
      return;
    }
    this.savingVersioning.set(true);
    try {
      await firstValueFrom(this.applicationService.patch(application.id!, patch));
      this.toast.success('Application has been updated');
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) {
        this.toast.error(msg);
      }
    } finally {
      this.savingVersioning.set(false);
    }
  }

  protected updateApplicationName(application: Application, name: string): void {
    this.savingApplicationName.set(true);
    this.applicationService
      .update({...application, name})
      .pipe(takeUntil(this.destroyed$))
      .subscribe({
        next: () => this.toast.success('Application has been updated'),
        error: (e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
        },
      })
      .add(() => this.savingApplicationName.set(false));
  }

  protected updateVersionName(application: Application, version: ApplicationVersion, name: string): void {
    this.savingVersionId.set(version.id);
    this.applicationService
      .updateApplicationVersion(application, {...version, name})
      .pipe(takeUntil(this.destroyed$))
      .subscribe({
        next: () => this.toast.success('Version has been updated'),
        error: (e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
        },
      })
      .add(() => this.savingVersionId.set(undefined));
  }

  async createVersion(application: Application) {
    this.newVersionForm.markAllAsTouched();
    if (this.newVersionForm.valid && application) {
      this.newVersionFormLoading.set(true);
      let res;
      const resources: ApplicationVersionResource[] = this.newVersionForm.controls.resources.controls
        .map((g) => ({
          name: g.controls.name.value,
          content: g.controls.content.value,
          visibleToCustomers: g.controls.visibleToCustomers.value,
        }))
        .filter((r) => r.name && r.content);

      if (application.type === 'docker') {
        res = this.applicationService.createApplicationVersionForDocker(
          application,
          {
            name: this.newVersionForm.controls.versionName.value!,
            linkTemplate: this.newVersionForm.controls.linkTemplate.value!,
            resources,
          },
          this.newVersionForm.controls.docker.controls.compose.value!,
          {
            template: this.newVersionForm.controls.docker.controls.template.value,
            formConfiguration: this.newVersionForm.controls.formConfiguration.value,
            formTemplate: this.newVersionForm.controls.formTemplate.value,
          }
        );
      } else {
        const versionFormVal = this.newVersionForm.controls.kubernetes.value;
        res = this.applicationService.createApplicationVersionForKubernetes(
          application,
          {
            name: this.newVersionForm.controls.versionName.value!,
            linkTemplate: this.newVersionForm.controls.linkTemplate.value!,
            chartType: versionFormVal.chartType!,
            chartName: versionFormVal.chartName ?? undefined,
            chartUrl: versionFormVal.chartUrl!,
            chartVersion: versionFormVal.chartVersion!,
            resources,
          },
          versionFormVal.baseValues,
          {
            template: versionFormVal.template,
            formConfiguration: this.newVersionForm.controls.formConfiguration.value,
            formTemplate: this.newVersionForm.controls.formTemplate.value,
          }
        );
      }

      try {
        const av = await firstValueFrom(res);
        this.toast.success(`${av.name} created successfully`);
        this.newVersionForm.reset();
        this.enableTypeSpecificGroups(application);
      } catch (e) {
        const msg = getFormDisplayedError(e);
        if (msg) {
          this.toast.error(msg);
        }
      } finally {
        this.newVersionFormLoading.set(false);
      }
    }
  }

  async fillVersionFormWith(application: Application, version: ApplicationVersion) {
    this.isVersionFormExpanded.set(true);
    const val = await this.loadVersionDetails(application, version);
    if (val) {
      this.newVersionForm.controls.resources.clear();
      for (const _ of val.resources ?? []) {
        this.addResource();
      }
      this.newVersionForm.patchValue(val);
    }
  }

  async loadVersionDetails(application: Application, version: ApplicationVersion) {
    try {
      const resources = await firstValueFrom(this.applicationService.getResources(application.id!, version.id!));
      const formConfiguration = await firstValueFrom(
        this.applicationService.getFormConfigurationFile(application.id!, version.id!)
      );
      const formTemplate = await firstValueFrom(
        this.applicationService.getFormTemplateFile(application.id!, version.id!)
      );
      if (application.type === 'kubernetes') {
        const template = await firstValueFrom(this.applicationService.getTemplateFile(application.id!, version.id!));
        const baseValues = await firstValueFrom(this.applicationService.getValuesFile(application.id!, version.id!));
        return {
          linkTemplate: version.linkTemplate,
          formConfiguration,
          formTemplate,
          kubernetes: {
            chartType: version.chartType,
            chartName: version.chartName,
            chartUrl: version.chartUrl,
            chartVersion: version.chartVersion,
            baseValues,
            template,
          },
          resources,
        };
      } else if (application.type === 'docker') {
        const template = await firstValueFrom(this.applicationService.getTemplateFile(application.id!, version.id!));
        const compose = await firstValueFrom(this.applicationService.getComposeFile(application.id!, version.id!));
        return {
          linkTemplate: version.linkTemplate,
          formConfiguration,
          formTemplate,
          docker: {
            compose,
            template,
          },
          resources,
        };
      }
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) {
        this.toast.error(msg);
      }
      return undefined;
    }
    return undefined;
  }

  deleteApplication(application: Application) {
    this.overlay
      .confirm(`Really delete ${application.name}?`)
      .pipe(
        filter((result) => result === true),
        switchMap(async () => {
          await lastValueFrom(this.applicationService.delete(application));
          return this.router.navigate(['/applications']);
        }),
        catchError((e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
          return EMPTY;
        })
      )
      .subscribe();
  }

  archiveVersion(application: Application, version: ApplicationVersion) {
    this.overlay
      .confirm(`Really archive ${version.name}? Existing deployments will continue to work.`)
      .pipe(
        filter((result) => result === true),
        switchMap(() =>
          this.applicationService.updateApplicationVersion(application, {
            ...version,
            archivedAt: new Date().toISOString(),
          })
        ),
        catchError((e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
          return EMPTY;
        })
      )
      .subscribe();
  }

  async bulkArchiveVersions(app: Application) {
    const versions = this.selectedVersions().filter((version) => !isArchived(version));
    if (versions.length === 0) {
      this.toast.info('All selected versions are already archived');
      return;
    }
    this.overlay
      .confirm(`Really archive ${versions.length} versions? Existing deployments will continue to work.`)
      .pipe(
        filter((it) => it === true),
        switchMap(() =>
          this.applicationService.patch(app.id!, {
            versions: versions.map((version) => ({id: version.id!, archivedAt: new Date().toISOString()})),
          })
        )
      )
      .subscribe({
        next: () => {
          this.toast.success(`${versions.length} archived`);
          this.selectedVersionIds.set(new Set());
        },
        error: (e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
        },
      });
  }

  async deleteVersion(application: Application, version: ApplicationVersion) {
    if (!(await firstValueFrom(this.overlay.confirm(`Really delete ${version.name}? This cannot be undone.`)))) {
      return;
    }
    try {
      await firstValueFrom(this.applicationService.deleteApplicationVersion(application, version));
      this.selectedVersionIds.update((ids) => new Set([...ids].filter((id) => id !== version.id)));
      this.toast.success(`${version.name} deleted`);
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) {
        this.toast.error(msg);
      }
    }
  }

  async bulkDeleteVersions(application: Application) {
    const versions = this.selectedVersions();
    if (
      !(await firstValueFrom(
        this.overlay.confirm({
          message: {
            message: `Really delete ${versions.length} versions? This cannot be undone.`,
            alert: {
              type: 'info',
              message:
                'Versions that a deployment uses or that are the only version of an entitlement will be skipped.',
            },
          },
        })
      ))
    ) {
      return;
    }
    try {
      const failed = await this.applicationService.deleteApplicationVersions(application, versions);
      this.selectedVersionIds.set(new Set());
      const deletedCount = versions.length - failed.length;
      if (deletedCount > 0) {
        this.toast.success(`${deletedCount} deleted`);
      }
      const skippedByReason = new Map<string, string[]>();
      for (const {version, error} of failed) {
        const reason = getFormDisplayedError(error) ?? 'Unknown error';
        skippedByReason.set(reason, [...(skippedByReason.get(reason) ?? []), version.name]);
      }
      for (const [reason, names] of skippedByReason) {
        this.toast.error(`Skipped ${names.join(', ')}: ${reason}`);
      }
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) {
        this.toast.error(msg);
      }
    }
  }

  async unArchiveVersion(application: Application, version: ApplicationVersion) {
    try {
      await lastValueFrom(
        this.applicationService.updateApplicationVersion(application, {
          ...version,
          archivedAt: undefined,
        })
      );
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) {
        this.toast.error(msg);
      }
    }
  }

  protected hideVersionDetails(): void {
    this.versionDetailsModalRef?.close();
    this.versionDetail.set(undefined);
  }

  async openVersionDetails(application: Application, version: ApplicationVersion) {
    this.hideVersionDetails();
    const val = await this.loadVersionDetails(application, version);
    if (val) {
      this.versionDetail.set({
        application,
        version,
        linkTemplate: val.linkTemplate ?? '',
        formConfiguration: val.formConfiguration,
        formTemplate: val.formTemplate,
        kubernetes: val.kubernetes,
        docker: val.docker,
        resources: val.resources ?? [],
      });
      this.versionDetailsModalRef = this.overlay.showModal(this.versionDetailsModal());
    }
  }

  private enableTypeSpecificGroups(app: Application) {
    if (app.type === 'kubernetes') {
      enableControlsWithoutEvent(this.newVersionForm.controls.kubernetes);
      disableControlsWithoutEvent(this.newVersionForm.controls.docker);
    } else {
      enableControlsWithoutEvent(this.newVersionForm.controls.docker);
      disableControlsWithoutEvent(this.newVersionForm.controls.kubernetes);
    }
  }

  public async uploadImage(data: Application) {
    const fileId = await firstValueFrom(this.imageUploadService.showDialog({imageUrl: data.imageUrl}));
    if (!fileId || data.imageUrl?.includes(fileId)) {
      return;
    }
    await firstValueFrom(this.applicationService.patchImage(data.id!, fileId));
  }

  protected async updateTitleImage(application: Application, fileId: string) {
    try {
      await firstValueFrom(this.applicationService.patchTitleImage(application.id!, fileId));
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) {
        this.toast.error(msg);
      }
    }
  }

  protected toggleVersionSelected(version: ApplicationVersion): void {
    const id = version.id;
    if (id === undefined) {
      return;
    }

    this.selectedVersionIds.update((ids) => {
      const next = new Set(ids);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  protected isVersionSelected(version: ApplicationVersion): boolean {
    return version.id !== undefined && this.selectedVersionIds().has(version.id);
  }

  protected toggleAllVersionsSelected() {
    if (this.isAllVersionsSelected()) {
      this.selectedVersionIds.set(new Set());
    } else {
      this.selectedVersionIds.set(
        new Set((this.visibleVersions() ?? []).map((v) => v.id).filter((id) => id !== undefined))
      );
    }
  }

  toggleResourcePreview(index: number) {
    this.resourcePreviewIndices.update((set) => {
      const next = new Set(set);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  addResource() {
    this.newVersionForm.controls.resources.push(
      new FormGroup({
        name: new FormControl('', {nonNullable: true, validators: [Validators.required]}),
        content: new FormControl('', {nonNullable: true, validators: [Validators.required]}),
        visibleToCustomers: new FormControl(false, {nonNullable: true}),
      })
    );
  }

  removeResource(index: number) {
    this.newVersionForm.controls.resources.removeAt(index);
  }
}
