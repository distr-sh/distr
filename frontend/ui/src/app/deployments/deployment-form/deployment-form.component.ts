import {AsyncPipe} from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  Injector,
  input,
  linkedSignal,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormBuilder,
  NG_VALUE_ACCESSOR,
  NgControl,
  ReactiveFormsModule,
  TouchedChangeEvent,
  Validators,
} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {
  ApplicationVersionResource,
  DeploymentTarget,
  DeploymentType,
  DeploymentWithLatestRevision,
  HelmOptions,
} from '@distr-sh/distr-sdk';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  defer,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  firstValueFrom,
  forkJoin,
  map,
  merge,
  NEVER,
  Observable,
  of,
  shareReplay,
  startWith,
  Subject,
  Subscription,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import {isArchived} from '../../../util/dates';
import {fromBase64, toBase64} from '../../../util/encoding';
import {getFormDisplayedError} from '../../../util/errors';
import {DURATION_REGEX, HELM_RELEASE_NAME_MAX_LENGTH, HELM_RELEASE_NAME_REGEX} from '../../../util/validation';
import {
  allowsAutomaticUpdates,
  applicationVersionComparator,
  latestApplicationVersion,
  sortApplicationVersions,
} from '../../../util/versions';
import {AlertComponent} from '../../components/alert/alert.component';
import {EditorComponent} from '../../components/editor.component';
import {PillTabBarComponent} from '../../components/pill-tab-bar.component';
import {TabBarComponent, TabItem} from '../../components/tab-bar.component';
import {AutotrimDirective} from '../../directives/autotrim.directive';
import {InnerMarkdownDirective} from '../../directives/inner-markdown.directive';
import {mightMissArtifactEntitlements} from '../../licenses/artifact-entitlements/missing-artifact-entitlements';
import {ApplicationEntitlementsService} from '../../services/application-entitlements.service';
import {ApplicationsService} from '../../services/applications.service';
import {ArtifactEntitlementsService} from '../../services/artifact-entitlements.service';
import {ArtifactsService} from '../../services/artifacts.service';
import {AuthService} from '../../services/auth.service';
import {DeploymentTargetsService} from '../../services/deployment-targets.service';
import {FeatureFlagService} from '../../services/feature-flag.service';
import {OrganizationService} from '../../services/organization.service';
import {OverlayService} from '../../services/overlay.service';
import {
  DeploymentConfigurationMode,
  DeploymentForm,
  DeploymentFormConfiguration,
  DeploymentFormRenderRequest,
  DeploymentFormState,
  DeploymentRequestWithForm,
} from '../../types/deployment-form';
import {
  applyDeploymentFormVisibility,
  buildDeploymentFormControls,
  deploymentFormAnswers,
  DeploymentFormControls,
} from './deployment-form-controls';
import {DeploymentFormFieldsComponent} from './deployment-form-fields.component';

export type DeploymentFormValue = Partial<{
  deploymentId: string;
  applicationId: string;
  applicationVersionId: string;
  applicationEntitlementId: string;
  valuesYaml: string;
  releaseName: string;
  envFileData: string;
  swarmMode: boolean;
  forceRestart: boolean;
  ignoreRevisionSkew: boolean;
  automaticApplicationUpdatesEnabled: boolean;
  helmOptions: Partial<HelmOptions>;
  configurationMode: DeploymentConfigurationMode;
  formState: DeploymentFormState;
}>;

/**
 * Leaves out automaticApplicationUpdatesEnabled, which belongs to the deployment rather than to its revision: a request
 * that repeats it is rejected once the application no longer allows automatic updates.
 */
export function mapToDeploymentFormValue(deployment: DeploymentWithLatestRevision): DeploymentFormValue {
  return {
    deploymentId: deployment.id,
    applicationId: deployment.application.id,
    applicationVersionId: deployment.applicationVersionId,
    applicationEntitlementId: deployment.applicationEntitlementId,
    releaseName: deployment.releaseName,
    valuesYaml: deployment.valuesYaml ? fromBase64(deployment.valuesYaml) : undefined,
    swarmMode: deployment.dockerType === 'swarm',
    envFileData: deployment.envFileData ? fromBase64(deployment.envFileData) : undefined,
    helmOptions: deployment.helmOptions,
  };
}

export function mapToDeploymentRequest(
  value: DeploymentFormValue,
  deploymentTarget: DeploymentTarget
): DeploymentRequestWithForm {
  return {
    configurationMode: value.configurationMode,
    formState: value.formState,
    deploymentTargetId: deploymentTarget.id!,
    applicationVersionId: value.applicationVersionId!,
    applicationEntitlementId: value.applicationEntitlementId || undefined,
    deploymentId: value.deploymentId || undefined,
    releaseName: value.releaseName || undefined,
    valuesYaml: value.valuesYaml ? toBase64(value.valuesYaml) : undefined,
    dockerType: deploymentTarget.type === 'docker' ? (value.swarmMode ? 'swarm' : 'compose') : undefined,
    envFileData: value.envFileData ? toBase64(value.envFileData) : undefined,
    forceRestart: value.forceRestart ?? false,
    ignoreRevisionSkew: value.ignoreRevisionSkew ?? false,
    // Absent while the control is disabled, which leaves the deployment's setting as it is.
    automaticApplicationUpdatesEnabled: value.automaticApplicationUpdatesEnabled,
    helmOptions: value.helmOptions as HelmOptions | undefined,
  };
}

type DeploymentFormValueCallback = (v: DeploymentFormValue | undefined) => void;

type DeploymentFormTab = 'environment' | 'compose' | 'values' | `resource-${number}`;

@Component({
  selector: 'app-deployment-form',
  imports: [
    ReactiveFormsModule,
    AsyncPipe,
    EditorComponent,
    AutotrimDirective,
    RouterLink,
    InnerMarkdownDirective,
    AlertComponent,
    TabBarComponent,
    PillTabBarComponent,
    DeploymentFormFieldsComponent,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DeploymentFormComponent),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './deployment-form.component.html',
})
export class DeploymentFormComponent implements OnInit, AfterViewInit, OnDestroy, ControlValueAccessor {
  disableApplicationSelect = input(false);
  deploymentType = input<DeploymentType>('docker');
  customerOrganizationId = input<string>();
  deploymentTargetName = input<string>('default');
  /** Absent while the deployment target does not exist yet, where customerOrganizationId scopes the form instead. */
  deploymentTargetId = input<string>();

  protected readonly secretsUrl = computed(() => {
    const customerOrgId = this.customerOrganizationId();
    if (customerOrgId) return `/customers/${customerOrgId}/secrets`;
    return this.auth.isVendor() ? '/settings/organization/secrets' : '/secrets';
  });

  /**
   * Links to /licenses for customers or /customers/$customerOrgId/licenses for vendors/partners.
   * For internal deployments (no customerOrgId) licenses are not available.
   */
  protected readonly licenseKeysUrl = computed(() => {
    if (this.auth.isCustomer()) return '/licenses';
    const customerOrgId = this.customerOrganizationId();
    if (customerOrgId) return `/customers/${customerOrgId}/licenses`;
    return null;
  });

  protected readonly featureFlags = inject(FeatureFlagService);
  protected readonly auth = inject(AuthService);
  private readonly applications = inject(ApplicationsService);
  private readonly applicationEntitlements = inject(ApplicationEntitlementsService);
  private readonly artifacts = inject(ArtifactsService);
  private readonly artifactEntitlements = inject(ArtifactEntitlementsService);
  private readonly organization = inject(OrganizationService);
  private readonly deploymentTargets = inject(DeploymentTargetsService);
  private readonly overlay = inject(OverlayService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly injector = inject(Injector);

  protected readonly deployForm = this.fb.group({
    deploymentId: this.fb.control<string | undefined>(undefined),
    applicationId: this.fb.control('', Validators.required),
    applicationVersionId: this.fb.control('', Validators.required),
    applicationEntitlementId: this.fb.control('', Validators.required),
    releaseName: this.fb.control('', [
      Validators.required,
      Validators.maxLength(HELM_RELEASE_NAME_MAX_LENGTH),
      Validators.pattern(HELM_RELEASE_NAME_REGEX),
    ]),
    valuesYaml: this.fb.control(''),
    envFileData: this.fb.control(''),
    swarmMode: this.fb.control(false),
    forceRestart: this.fb.control(false),
    ignoreRevisionSkew: this.fb.control(false),
    automaticApplicationUpdatesEnabled: this.fb.control(false),
    helmOptionsEnabled: this.fb.control(false),
    helmOptions: this.fb.group({
      timeout: this.fb.control('10m', [Validators.required, Validators.pattern(DURATION_REGEX)]),
      waitStrategy: this.fb.control('watcher', [Validators.required]),
      rollbackOnFailure: this.fb.control(true),
      cleanupOnFailure: this.fb.control(true),
      forceConflicts: this.fb.control(false),
    }),
    configurationMode: this.fb.control<DeploymentConfigurationMode>('manual'),
  });
  protected readonly configurationMode = toSignal(
    this.deployForm.controls.configurationMode.valueChanges.pipe(
      startWith(this.deployForm.controls.configurationMode.value)
    ),
    {requireSync: true}
  );
  protected readonly configurationModeTab = linkedSignal(() => this.configurationMode());
  protected readonly configurationModeTabs: TabItem<DeploymentConfigurationMode>[] = [
    {id: 'form', label: 'Form'},
    {id: 'manual', label: 'Manual'},
  ];
  /** Undefined until the configuration of the selected version is loaded and null when that version has none. */
  protected readonly formConfiguration = signal<DeploymentFormConfiguration | null | undefined>(undefined);
  protected readonly deploymentFormControls = signal<DeploymentFormControls | undefined>(undefined);
  protected readonly deploymentForm = signal<DeploymentForm | undefined>(undefined);
  /** The configuration is valid only while its render belongs to the current answers, which it does not during the debounce after a change. */
  private readonly answersJson = signal<string | undefined>(undefined);
  private readonly renderedAnswersJson = signal<string | undefined>(undefined);
  private renderRequest?: DeploymentFormRenderRequest;
  protected readonly deploymentFormPending = signal(false);
  protected readonly deploymentFormError = signal<string | undefined>(undefined);
  protected readonly lockedFields = signal<ReadonlySet<string>>(new Set());
  private readonly configurationErrorsVisible = signal(false);
  protected readonly configurationErrors = computed<ReadonlyMap<string, string>>(() =>
    this.configurationErrorsVisible()
      ? new Map((this.deploymentForm()?.errors ?? []).map((error) => [error.path, error.message]))
      : new Map()
  );
  protected readonly isFormMissing = computed(
    () => this.configurationMode() === 'form' && this.formConfiguration() === null
  );
  protected readonly renderedConfiguration = computed(() => {
    const form = this.deploymentForm();
    if (
      !form ||
      this.answersJson() !== this.renderedAnswersJson() ||
      this.deploymentFormPending() ||
      this.deploymentFormError() ||
      form.errors.length ||
      form.renderError
    ) {
      return undefined;
    }
    return this.fb.control({disabled: true, value: fromBase64(form.valuesYaml ?? form.envFileData ?? '')});
  });
  private readonly configurationValid = computed(() => {
    if (this.configurationMode() === 'manual') {
      return (
        this.formConfiguration() === null ||
        this.isEditingWithoutForm() ||
        (!!this.deploymentFormControls() && this.canEditManually())
      );
    }
    return !!this.renderedConfiguration();
  });
  protected readonly canEditManually = signal(false);
  /** Set once the user edits an existing deployment manually because its form could not be loaded. */
  protected readonly isEditingWithoutForm = signal(false);
  private readonly formRetry$ = new Subject<void>();
  private plainTemplate = '';
  private templateVersionId?: string;
  private manualStart = '';
  private initialValue?: DeploymentFormValue;
  private hasFormAnswers = false;
  private isConfigurationModeChosen = false;
  private draftFormState?: DeploymentFormState;
  private configurationVisibilitySubscription?: Subscription;
  private readonly choicesRefresh$ = new Subject<void>();
  protected readonly isRefreshingChoices = signal(false);
  protected readonly composeFile = this.fb.control({disabled: true, value: ''});
  protected readonly resources = signal<ApplicationVersionResource[]>([]);
  protected readonly tabs = computed<TabItem<DeploymentFormTab>[]>(() => [
    ...(this.deploymentType() === 'kubernetes'
      ? [{id: 'values' as const, label: 'Helm Values'}]
      : [
          {id: 'environment' as const, label: 'Environment'},
          {id: 'compose' as const, label: 'Docker Compose File'},
        ]),
    ...this.resources().map((resource, index) => ({id: `resource-${index}` as const, label: resource.name})),
  ]);
  protected readonly activeTab = linkedSignal<
    {tabs: TabItem<DeploymentFormTab>[]; mode: DeploymentConfigurationMode},
    DeploymentFormTab
  >({
    source: () => ({tabs: this.tabs(), mode: this.configurationMode()}),
    computation: ({tabs, mode}, previous) =>
      previous?.source.mode === mode && tabs.some((tab) => tab.id === previous.value)
        ? previous.value
        : (tabs[0]?.id ?? 'values'),
  });

  private readonly deploymentId$ = this.deployForm.controls.deploymentId.valueChanges.pipe(
    startWith(this.deployForm.controls.deploymentId.value),
    distinctUntilChanged(),
    shareReplay(1)
  );

  private readonly applicationId$ = this.deployForm.controls.applicationId.valueChanges.pipe(
    startWith(this.deployForm.controls.applicationId.value),
    distinctUntilChanged(),
    shareReplay(1)
  );

  private readonly applicationVersionId$ = this.deployForm.controls.applicationVersionId.valueChanges.pipe(
    startWith(this.deployForm.controls.applicationVersionId.value),
    distinctUntilChanged(),
    shareReplay(1)
  );

  private readonly applicationEntitlementId$ = this.deployForm.controls.applicationEntitlementId.valueChanges.pipe(
    startWith(this.deployForm.controls.applicationEntitlementId.value),
    distinctUntilChanged(),
    shareReplay(1)
  );

  private readonly deploymentType$ = toObservable(this.deploymentType);
  private readonly customerOrganizationId$ = toObservable(this.customerOrganizationId);

  protected readonly allApplicationEntitlements$ = this.featureFlags.isLicensingEnabled$.pipe(
    switchMap((enabled) => (enabled ? this.applicationEntitlements.list() : of([])))
  );

  protected readonly applicationEntitlements$ = combineLatest([
    this.applicationId$,
    this.featureFlags.isLicensingEnabled$,
    this.customerOrganizationId$,
  ]).pipe(
    switchMap(([applicationId, isLicensingEnabled, customerOrgId]) =>
      isLicensingEnabled && applicationId && (this.auth.isCustomer() || customerOrgId)
        ? this.applicationEntitlements
            .list(applicationId)
            .pipe(
              map((entitlements) =>
                this.auth.isVendor() || this.auth.isPartner()
                  ? entitlements.filter((l) => l.customerOrganizationId === customerOrgId)
                  : entitlements
              )
            )
        : of([])
    ),
    distinctUntilChanged(),
    shareReplay(1)
  );

  protected readonly artifactEntitlementsWarningVisible$ = combineLatest([
    this.featureFlags.isLicensingEnabled$,
    this.customerOrganizationId$,
  ]).pipe(
    switchMap(([isLicensingEnabled, customerOrgId]) =>
      isLicensingEnabled && customerOrgId && this.auth.isVendor()
        ? combineLatest([this.organization.get(), this.artifacts.list(), this.artifactEntitlements.list()]).pipe(
            map(([organization, artifacts, entitlements]) =>
              mightMissArtifactEntitlements(organization, artifacts, entitlements, customerOrgId)
            )
          )
        : of(false)
    ),
    distinctUntilChanged(),
    shareReplay(1)
  );

  protected readonly licenseUpdateRequired$ = new BehaviorSubject<boolean>(false);

  /**
   * The license control is VISIBLE for users editing a customer managed deployment.
   */
  protected readonly licenseControlVisible$ = combineLatest([
    this.allApplicationEntitlements$,
    this.customerOrganizationId$,
  ]).pipe(
    map(([entitlements, customerOrgId]) => (this.auth.isCustomer() || !!customerOrgId) && entitlements.length > 0),
    distinctUntilChanged(),
    shareReplay(1)
  );

  /**
   * The license control is ENABLED when deploying to a customer managed target and there is no deployment yet,
   * or the deployment was created without an initial license, and license management was later activated.
   * A vendor might be required to choose a license for a customer managed deployment target with no previous
   * deployment but they may only choose a license owned by the same customer.
   */
  private readonly licenseControlEnabled$ = combineLatest([
    this.licenseControlVisible$,
    this.deploymentId$,
    this.licenseUpdateRequired$,
  ]).pipe(
    map(([isVisible, deploymentId, licenseUpdateRequired]) => isVisible && (!deploymentId || licenseUpdateRequired)),
    distinctUntilChanged(),
    shareReplay(1)
  );

  protected readonly swarmModeVisible$ = toObservable(computed(() => this.deploymentType() === 'docker'));

  protected readonly applications$ = combineLatest([
    this.applications.list(),
    this.deploymentType$,
    this.customerOrganizationId$,
    this.allApplicationEntitlements$,
  ]).pipe(
    map(([applications, applicationType, customerOrganizationId, entitlements]) =>
      applications.filter(
        (application) =>
          application.type === applicationType &&
          (!customerOrganizationId ||
            entitlements.length === 0 ||
            entitlements.some(
              (license) =>
                license.applicationId === application.id && license.customerOrganizationId === customerOrganizationId
            ))
      )
    )
  );

  private selectedApplication$ = combineLatest([this.applicationId$, this.applications$]).pipe(
    map(([applicationId, applications]) => applications.find((application) => application.id === applicationId)),
    distinctUntilChanged((a, b) => a?.id === b?.id),
    shareReplay(1)
  );

  private readonly selectedLicense$ = combineLatest([
    this.applicationEntitlementId$,
    this.applicationEntitlements$,
  ]).pipe(map(([entitlementId, entitlements]) => entitlements.find((entitlement) => entitlement.id === entitlementId)));

  protected availableApplicationVersions$ = combineLatest([
    this.licenseControlVisible$,
    this.selectedLicense$,
    this.selectedApplication$,
    this.applicationVersionId$,
  ]).pipe(
    map(([shouldShowLicense, license, application, selectedApplicationVersionId]) => {
      let versions;

      if (shouldShowLicense) {
        // if the license has no version associations, assume that the application has all available versions
        versions = license?.versions?.length ? license.versions : (application?.versions ?? []);
      } else {
        versions = application?.versions ?? [];
      }

      const filtered = versions.filter((av) => {
        if (av.id === selectedApplicationVersionId) {
          return true;
        }
        return !isArchived(av);
      });
      return sortApplicationVersions(application?.versioningStrategy, filtered, application?.versions ?? versions);
    }),
    shareReplay(1)
  );

  private readonly latestAvailableApplicationVersion$ = combineLatest([
    this.selectedApplication$,
    this.availableApplicationVersions$,
  ]).pipe(
    map(([application, versions]) =>
      latestApplicationVersion(
        applicationVersionComparator(application?.versioningStrategy, application?.versions ?? []),
        versions
      )
    ),
    shareReplay(1)
  );

  protected readonly automaticUpdatesVisible$ = combineLatest([
    this.featureFlags.isAutoUpdatesEnabled$,
    this.selectedApplication$,
  ]).pipe(
    map(([enabled, application]) => enabled && application !== undefined && allowsAutomaticUpdates(application)),
    distinctUntilChanged(),
    shareReplay(1)
  );

  // A deployment keeps the flag after the application stops allowing automatic updates, where the
  // hidden toggle can no longer clear it. The deployment therefore counts as automatically updated
  // only while the toggle is shown, so that a saved change does not move it to the latest version.
  private readonly automaticUpdatesEnabled$ = combineLatest([
    this.deployForm.controls.automaticApplicationUpdatesEnabled.valueChanges.pipe(
      startWith(this.deployForm.controls.automaticApplicationUpdatesEnabled.value)
    ),
    this.automaticUpdatesVisible$,
  ]).pipe(
    map(([enabled, visible]) => enabled && visible),
    distinctUntilChanged(),
    shareReplay(1)
  );

  private readonly destroyed$ = new Subject<void>();

  private onChange?: DeploymentFormValueCallback;
  private onTouched?: DeploymentFormValueCallback;

  private readonly deploymentFormChanges$ = toObservable(this.deploymentFormControls).pipe(
    switchMap((controls) => controls?.valueChanges ?? EMPTY)
  );

  ngOnInit(): void {
    merge(
      this.deployForm.valueChanges,
      this.deployForm.statusChanges,
      this.deploymentFormChanges$,
      toObservable(this.configurationValid, {injector: this.injector})
    )
      .pipe(takeUntil(this.destroyed$))
      .subscribe(() => {
        // value omits disabled controls, so add back the ones a caller still needs.
        const raw = this.deployForm.getRawValue();
        const controls = this.deploymentFormControls();
        const isFormMode = raw.configurationMode === 'form';
        const callbackArg: DeploymentFormValue | undefined =
          this.deployForm.valid && this.configurationValid()
            ? {
                ...this.deployForm.value,
                valuesYaml: isFormMode ? undefined : this.deployForm.value.valuesYaml,
                envFileData: isFormMode ? undefined : this.deployForm.value.envFileData,
                applicationId: raw.applicationId,
                applicationVersionId: raw.applicationVersionId,
                configurationMode: raw.configurationMode,
                formState:
                  controls && (isFormMode || this.hasFormAnswers) ? deploymentFormAnswers(controls) : undefined,
                swarmMode: raw.swarmMode,
              }
            : undefined;
        this.onChange?.(callbackArg);
        this.onTouched?.(callbackArg);
      });

    combineLatest([
      this.applicationId$,
      this.applicationVersionId$,
      this.deploymentId$,
      toObservable(this.deploymentTargetId, {injector: this.injector}),
      this.customerOrganizationId$,
      this.formRetry$.pipe(startWith(undefined)),
    ])
      .pipe(
        debounceTime(5),
        switchMap(([applicationId, applicationVersionId, deploymentId, deploymentTargetId, customerOrganizationId]) => {
          const controls = this.deploymentFormControls();
          const formState = controls ? deploymentFormAnswers(controls) : this.draftFormState;
          this.draftFormState = formState;
          this.replaceDeploymentFormControls(undefined, undefined);
          this.formConfiguration.set(undefined);
          this.deploymentForm.set(undefined);
          this.renderRequest = undefined;
          if (!applicationId || !applicationVersionId) {
            return EMPTY;
          }
          const request: DeploymentFormRenderRequest = {
            applicationVersionId,
            deploymentTargetId,
            deploymentId: deploymentId || undefined,
            customerOrganizationId: deploymentTargetId ? undefined : customerOrganizationId,
          };
          this.renderRequest = request;
          return this.loadFormConfiguration(applicationId, applicationVersionId).pipe(
            switchMap((configuration) => {
              if (!configuration) {
                this.draftFormState = undefined;
                return EMPTY;
              }
              return this.renderForm({...request, formState}).pipe(
                switchMap((form) => this.configurationAnswers(this.initDeploymentForm(configuration, form))),
                switchMap((answers) =>
                  this.renderForm({...request, formState: answers}).pipe(
                    tap((form) => this.showDeploymentForm(form, answers))
                  )
                )
              );
            })
          );
        }),
        takeUntil(this.destroyed$)
      )
      .subscribe();

    this.licenseControlEnabled$.pipe(takeUntil(this.destroyed$)).subscribe((licenseControlEnabled) => {
      if (licenseControlEnabled) {
        this.deployForm.controls.applicationEntitlementId.enable();
      } else {
        this.deployForm.controls.applicationEntitlementId.disable();
      }
    });

    this.deploymentType$.pipe(takeUntil(this.destroyed$)).subscribe((type) => {
      if (type) {
        if (type === 'kubernetes') {
          this.deployForm.controls.valuesYaml.enable();
          this.deployForm.controls.helmOptionsEnabled.enable();
          this.deployForm.controls.envFileData.disable();

          const targetName = this.deploymentTargetName();
          if (!this.deployForm.getRawValue().releaseName && targetName) {
            this.deployForm.patchValue({
              releaseName: targetName.trim().toLowerCase().replaceAll(/\W+/g, '-'),
            });
          }
        } else {
          this.deployForm.controls.envFileData.enable();
          this.deployForm.controls.valuesYaml.disable();
          this.deployForm.controls.helmOptionsEnabled.disable();
        }
      }
    });

    combineLatest([this.deploymentId$, this.deploymentType$])
      .pipe(takeUntil(this.destroyed$))
      .subscribe(([deploymentId, deploymentType]) => {
        if (deploymentType === 'kubernetes' && deploymentId) {
          this.deployForm.controls.ignoreRevisionSkew.enable();
        } else {
          this.deployForm.controls.ignoreRevisionSkew.disable();
        }
        if (deploymentType === 'kubernetes' && !deploymentId) {
          this.deployForm.controls.releaseName.enable();
        } else {
          this.deployForm.controls.releaseName.disable();
        }
      });

    this.deploymentId$.pipe(takeUntil(this.destroyed$)).subscribe((id) => {
      if (id) {
        this.deployForm.controls.applicationId.disable();
        this.deployForm.controls.swarmMode.disable();
        this.deployForm.controls.forceRestart.enable();
      } else {
        if (!this.disableApplicationSelect()) {
          this.deployForm.controls.applicationId.enable();
        }
        this.deployForm.controls.swarmMode.enable();
        this.deployForm.controls.forceRestart.disable();
      }
    });

    combineLatest([this.applicationId$, this.applicationVersionId$, this.deploymentType$])
      .pipe(
        debounceTime(5),
        switchMap(([applicationId, versionId, type]) =>
          versionId && applicationId && type === 'docker'
            ? this.applications.getComposeFile(applicationId, versionId).pipe(catchError(() => NEVER))
            : NEVER
        ),
        takeUntil(this.destroyed$)
      )
      .subscribe((composeFile) => {
        this.composeFile.patchValue(composeFile ?? '');
      });

    combineLatest([this.applicationId$, this.applicationVersionId$])
      .pipe(
        debounceTime(5),
        switchMap(([applicationId, versionId]) =>
          versionId && applicationId
            ? this.applications.getResources(applicationId, versionId).pipe(catchError(() => of([])))
            : of([])
        ),
        takeUntil(this.destroyed$)
      )
      .subscribe((resources) => this.resources.set(resources));

    this.applicationEntitlements$.pipe(takeUntil(this.destroyed$)).subscribe((entitlements) => {
      // Only update the form control, if the previously selected license is no longer in the list
      if (
        entitlements.length > 0 &&
        entitlements[0].id &&
        entitlements.every((l) => l.id !== this.deployForm.controls.applicationEntitlementId.value)
      ) {
        this.licenseUpdateRequired$.next(true);
        this.deployForm.controls.applicationEntitlementId.setValue(entitlements[0].id);
      }
    });

    combineLatest([
      this.availableApplicationVersions$,
      this.latestAvailableApplicationVersion$,
      this.automaticUpdatesEnabled$,
    ])
      .pipe(takeUntil(this.destroyed$))
      .subscribe(([versions, latest, automaticUpdates]) => {
        if (versions.length === 0) {
          this.deployForm.controls.applicationVersionId.setValue('');
          this.deployForm.controls.applicationVersionId.disable();
          return;
        }
        if (automaticUpdates) {
          // An automatically updated deployment always runs the latest version, so the version is
          // chosen here rather than left to be superseded by the first update.
          this.deployForm.controls.applicationVersionId.disable();
          if (latest?.id) {
            this.deployForm.controls.applicationVersionId.setValue(latest.id);
          }
          return;
        }
        this.deployForm.controls.applicationVersionId.enable();
        // Only update the form control, if the previously selected version is no longer in the list
        if (latest?.id && versions.every((v: {id?: string}) => v.id !== this.deployForm.value.applicationVersionId)) {
          this.deployForm.controls.applicationVersionId.setValue(latest.id);
        }
      });

    this.automaticUpdatesVisible$.pipe(takeUntil(this.destroyed$)).subscribe((visible) => {
      if (visible) {
        this.deployForm.controls.automaticApplicationUpdatesEnabled.enable();
      } else {
        this.deployForm.controls.automaticApplicationUpdatesEnabled.disable();
      }
    });

    this.deployForm.controls.helmOptionsEnabled.valueChanges.pipe(takeUntil(this.destroyed$)).subscribe((enabled) => {
      if (enabled) {
        this.deployForm.controls.helmOptions.enable();
      } else {
        this.deployForm.controls.helmOptions.disable();
      }
    });

    // This is needed because the first value could be missed otherwise
    // TODO: Find a better solution for this
    this.applicationEntitlementId$.pipe(takeUntil(this.destroyed$)).subscribe();

    // Disable application selector if requested
    if (this.disableApplicationSelect()) {
      this.deployForm.controls.applicationId.disable();
    }
  }

  ngAfterViewInit(): void {
    // adapted from https://github.com/angular/angular/issues/45089
    this.injector
      .get(NgControl)
      .control!.events.pipe(
        takeUntil(this.destroyed$),
        filter((event) => event instanceof TouchedChangeEvent && event.touched)
      )
      .subscribe(() => {
        this.deployForm.markAllAsTouched();
        this.configurationErrorsVisible.set(true);
      });
  }

  ngOnDestroy(): void {
    this.configurationVisibilitySubscription?.unsubscribe();
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  protected async selectConfigurationMode(mode: DeploymentConfigurationMode): Promise<void> {
    const currentMode = this.deployForm.controls.configurationMode;
    if (mode === currentMode.value) {
      return;
    }
    const editor = this.manualEditor();
    if (mode === 'manual') {
      if (this.hasFormAnswers && !(await this.renderLatestAnswers())) {
        this.configurationModeTab.set(currentMode.value);
        return;
      }
      const rendered = this.hasFormAnswers ? this.renderedConfiguration()?.value : undefined;
      this.manualStart = rendered ?? this.manualFallback();
      editor.setValue(this.manualStart);
    } else {
      if (
        editor.value !== this.manualStart &&
        !(await firstValueFrom(this.overlay.confirm('Switch to the form? Its answers will replace your manual edits.')))
      ) {
        this.configurationModeTab.set(currentMode.value);
        return;
      }
      editor.reset();
    }
    this.isConfigurationModeChosen = true;
    currentMode.setValue(mode);
  }

  protected retryLoadingForm() {
    this.formRetry$.next();
  }

  protected async editWithoutForm(): Promise<void> {
    this.isEditingWithoutForm.set(true);
    this.isConfigurationModeChosen = true;
    await this.selectConfigurationMode('manual');
  }

  private manualEditor() {
    return this.deploymentType() === 'kubernetes'
      ? this.deployForm.controls.valuesYaml
      : this.deployForm.controls.envFileData;
  }

  private manualFallback(): string {
    if (this.initialValue?.deploymentId) {
      return this.initialValue.valuesYaml ?? this.initialValue.envFileData ?? '';
    }
    return this.plainTemplate;
  }

  /** Renders the answers whose debounced render is still pending, so that the manual editor starts from them. */
  private async renderLatestAnswers(): Promise<boolean> {
    const controls = this.deploymentFormControls();
    if (!controls || !this.renderRequest || this.answersJson() === this.renderedAnswersJson()) {
      return true;
    }
    const answers = deploymentFormAnswers(controls);
    const form = await firstValueFrom(this.renderForm({...this.renderRequest, formState: answers}), {
      defaultValue: undefined,
    });
    if (!form || controls !== this.deploymentFormControls() || JSON.stringify(answers) !== this.answersJson()) {
      return false;
    }
    this.showDeploymentForm(form, answers);
    return true;
  }

  private showDeploymentForm(form: DeploymentForm, answers: DeploymentFormState) {
    this.deploymentForm.set(form);
    this.renderedAnswersJson.set(JSON.stringify(answers));
  }

  private loadFormConfiguration(
    applicationId: string,
    applicationVersionId: string
  ): Observable<DeploymentFormConfiguration | null> {
    return defer(() => {
      this.deploymentFormPending.set(true);
      return forkJoin({
        configuration: this.applications.getFormConfiguration(applicationId, applicationVersionId),
        template: this.applications.getTemplateFile(applicationId, applicationVersionId),
      });
    }).pipe(
      map(({configuration, template}) => {
        this.deploymentFormError.set(undefined);
        this.plainTemplate = template ?? '';
        const wasManual = !!this.initialValue?.deploymentId && this.initialValue.configurationMode !== 'form';
        this.canEditManually.set(!configuration || !!template?.trim() || wasManual || this.isEditingWithoutForm());
        if (configuration && (!this.isConfigurationModeChosen || !this.canEditManually())) {
          this.deployForm.controls.configurationMode.setValue('form');
        } else if (!configuration && !this.initialValue?.deploymentId) {
          this.deployForm.controls.configurationMode.setValue('manual');
        }
        // The form also reloads for another customer or deployment target, which must not discard manual edits.
        const isOtherVersion = this.templateVersionId !== applicationVersionId;
        this.templateVersionId = applicationVersionId;
        if (this.configurationMode() === 'manual' && !this.initialValue?.deploymentId && isOtherVersion) {
          this.manualStart = this.plainTemplate;
          this.manualEditor().setValue(this.manualStart);
        }
        this.formConfiguration.set(configuration);
        return configuration;
      }),
      catchError((e) => {
        this.deploymentFormError.set(getFormDisplayedError(e) ?? 'The configuration form could not be loaded.');
        return EMPTY;
      }),
      finalize(() => this.deploymentFormPending.set(false))
    );
  }

  private renderForm(request: DeploymentFormRenderRequest): Observable<DeploymentForm> {
    return defer(() => {
      this.deploymentFormPending.set(true);
      return this.deploymentTargets.renderDeploymentForm(request);
    }).pipe(
      tap(() => this.deploymentFormError.set(undefined)),
      catchError((e) => {
        this.deploymentFormError.set(getFormDisplayedError(e) ?? 'The configuration form could not be loaded.');
        return EMPTY;
      }),
      finalize(() => {
        this.deploymentFormPending.set(false);
        this.isRefreshingChoices.set(false);
      })
    );
  }

  private initDeploymentForm(configuration: DeploymentFormConfiguration, form: DeploymentForm): DeploymentFormControls {
    this.deploymentForm.set(form);
    this.lockedFields.set(new Set(form.lockedFields));
    const controls = buildDeploymentFormControls(configuration.fields, configuration.groups, form.formState);
    applyDeploymentFormVisibility(configuration, controls, this.lockedFields());
    this.replaceDeploymentFormControls(configuration, controls);
    return controls;
  }

  private replaceDeploymentFormControls(
    configuration: DeploymentFormConfiguration | undefined,
    controls: DeploymentFormControls | undefined
  ) {
    this.configurationVisibilitySubscription?.unsubscribe();
    // Subscribed before anything else reads the answers, so that every reader sees the groups a change shows or hides.
    this.configurationVisibilitySubscription =
      configuration && controls
        ? controls.valueChanges.subscribe(() => {
            this.hasFormAnswers = true;
            this.configurationErrorsVisible.set(true);
            applyDeploymentFormVisibility(configuration, controls, this.lockedFields());
            this.answersJson.set(JSON.stringify(deploymentFormAnswers(controls)));
          })
        : undefined;
    const answersJson = controls ? JSON.stringify(deploymentFormAnswers(controls)) : undefined;
    this.answersJson.set(answersJson);
    this.renderedAnswersJson.set(answersJson);
    this.deploymentFormControls.set(controls);
  }

  protected refreshChoices() {
    this.choicesRefresh$.next();
    this.isRefreshingChoices.set(this.deploymentFormPending());
  }

  private configurationAnswers(controls: DeploymentFormControls): Observable<DeploymentFormState> {
    const isFormMode = () => this.deployForm.controls.configurationMode.value === 'form';
    return merge(
      merge(this.deployForm.controls.configurationMode.valueChanges, controls.valueChanges).pipe(
        map(() => ({isFormMode: isFormMode(), answers: deploymentFormAnswers(controls)})),
        distinctUntilChanged(
          (a, b) => a.isFormMode === b.isFormMode && JSON.stringify(a.answers) === JSON.stringify(b.answers)
        ),
        filter((change) => change.isFormMode),
        debounceTime(300),
        map(({answers}) => answers)
      ),
      this.choicesRefresh$.pipe(
        filter(isFormMode),
        map(() => deploymentFormAnswers(controls))
      )
    );
  }

  registerOnChange(fn: DeploymentFormValueCallback): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: DeploymentFormValueCallback): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (isDisabled) {
      console.warn('DeploymentFormComponent does not support setDisabledState');
    }
  }

  writeValue(obj: DeploymentFormValue | null | undefined): void {
    this.initialValue = obj ?? undefined;
    this.isEditingWithoutForm.set(false);
    this.templateVersionId = undefined;
    this.manualStart = obj?.valuesYaml ?? obj?.envFileData ?? '';
    this.hasFormAnswers = !!obj?.formState || (!!obj?.deploymentId && obj.configurationMode === 'form');
    this.isConfigurationModeChosen = !!obj?.configurationMode;
    this.draftFormState = obj?.deploymentId ? undefined : obj?.formState;
    if (obj) {
      this.deployForm.patchValue({
        ...obj,
        helmOptionsEnabled: !!obj.helmOptions,
        configurationMode: obj.configurationMode ?? 'manual',
      });
    } else {
      this.deployForm.reset();
    }
  }
}
