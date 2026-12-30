import {OverlayModule} from '@angular/cdk/overlay';
import {AsyncPipe, NgPlural, NgPluralCase} from '@angular/common';
import {HttpErrorResponse} from '@angular/common/http';
import {Component, computed, inject, linkedSignal, resource, signal, TemplateRef} from '@angular/core';
import {takeUntilDestroyed, toSignal} from '@angular/core/rxjs-interop';
import {FormBuilder, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {
  faBox,
  faCheck,
  faCircleExclamation,
  faEllipsisVertical,
  faFileSignature,
  faGlobe,
  faKey,
  faLock,
  faPen,
  faRotate,
  faStar,
  faTrash,
  faTriangleExclamation,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import {
  catchError,
  distinctUntilChanged,
  filter,
  firstValueFrom,
  lastValueFrom,
  map,
  NEVER,
  of,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import {RelativeDatePipe} from '../../../util/dates';
import {shortDigest} from '../../../util/digest';
import {getFormDisplayedError} from '../../../util/errors';
import {refreshInBackground} from '../../../util/refresh';
import {SecureImagePipe} from '../../../util/secureImage';
import {BytesPipe} from '../../../util/units';
import {
  selectableVersioningStrategies,
  SelectableVersioningStrategy,
  versioningStrategyLabel,
} from '../../../util/versions';
import {AlertComponent} from '../../components/alert/alert.component';
import {BadgeSelectComponent, BadgeSelectOption} from '../../components/badge-select/badge-select.component';
import {ClipComponent} from '../../components/clip.component';
import {ModalComponent} from '../../components/modal/modal.component';
import {PageComponent} from '../../components/page.component';
import {PaginationComponent} from '../../components/pagination.component';
import {SearchBarComponent} from '../../components/search-bar.component';
import {SpinnerComponent} from '../../components/spinner/spinner.component';
import {TitleImagePickerComponent} from '../../components/title-image-picker/title-image-picker.component';
import {UuidComponent} from '../../components/uuid';
import {AutotrimDirective} from '../../directives/autotrim.directive';
import {RequireVendorDirective} from '../../directives/required-role.directive';
import {
  ArtifactsService,
  ArtifactUpstreamAuth,
  ArtifactWithTags,
  HasDownloads,
  TaggedArtifactVersion,
  UpstreamAuthType,
} from '../../services/artifacts.service';
import {AuthService} from '../../services/auth.service';
import {ContextService} from '../../services/context.service';
import {CustomerOrganizationsService} from '../../services/customer-organizations.service';
import {FeatureFlagService} from '../../services/feature-flag.service';
import {ImageUploadService} from '../../services/image-upload.service';
import {OrganizationService} from '../../services/organization.service';
import {DialogRef, OverlayService} from '../../services/overlay.service';
import {ServiceAccountsService} from '../../services/service-accounts.service';
import {ToastService} from '../../services/toast.service';
import {UsersService} from '../../services/users.service';
import {
  ArtifactPublicBadgeComponent,
  ArtifactsDownloadCountComponent,
  ArtifactsDownloadedByComponent,
  ArtifactsHashComponent,
} from '../components';

const listedSkippedTagsCount = 10;

@Component({
  selector: 'app-artifact-tags',
  imports: [
    FaIconComponent,
    AsyncPipe,
    UuidComponent,
    RelativeDatePipe,
    ArtifactPublicBadgeComponent,
    ArtifactsDownloadCountComponent,
    ArtifactsDownloadedByComponent,
    ArtifactsHashComponent,
    ClipComponent,
    SpinnerComponent,
    BytesPipe,
    SecureImagePipe,
    RequireVendorDirective,
    OverlayModule,
    ReactiveFormsModule,
    AutotrimDirective,
    PageComponent,
    SearchBarComponent,
    PaginationComponent,
    TitleImagePickerComponent,
    BadgeSelectComponent,
    AlertComponent,
    NgPlural,
    NgPluralCase,
    ModalComponent,
  ],
  templateUrl: './artifact-versions.component.html',
})
export class ArtifactVersionsComponent {
  protected readonly auth = inject(AuthService);
  private readonly artifacts = inject(ArtifactsService);
  private readonly usersService = inject(UsersService);
  private readonly customerOrganizationsService = inject(CustomerOrganizationsService);
  private readonly serviceAccountsService = inject(ServiceAccountsService);
  private readonly featureFlags = inject(FeatureFlagService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly organization = inject(OrganizationService);
  private readonly contextService = inject(ContextService);
  private readonly overlay = inject(OverlayService);
  private readonly imageUploadService = inject(ImageUploadService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly faBox = faBox;
  protected readonly faXmark = faXmark;
  protected readonly faTrash = faTrash;
  protected readonly faEllipsisVertical = faEllipsisVertical;
  protected readonly faFileSignature = faFileSignature;
  protected readonly faRotate = faRotate;
  protected readonly faPen = faPen;
  protected readonly faKey = faKey;
  protected readonly faGlobe = faGlobe;
  protected readonly faLock = faLock;
  protected readonly faCheck = faCheck;
  protected readonly faCircleExclamation = faCircleExclamation;
  protected readonly faTriangleExclamation = faTriangleExclamation;
  protected readonly faStar = faStar;

  protected readonly syncing = signal(false);
  protected readonly syncSkippedTags = signal<
    {artifactId: string; count: number; listed: string; unlistedCount: number} | undefined
  >(undefined);
  protected readonly savingVersioningStrategy = signal(false);
  protected readonly versioningStrategyOptions: BadgeSelectOption<SelectableVersioningStrategy>[] =
    selectableVersioningStrategies.map((strategy) => ({
      value: strategy,
      label: versioningStrategyLabel(strategy),
      variant: 'neutral',
    }));

  protected readonly showDropdown = signal(false);
  protected readonly signatureOverlayDigest = signal<string | void>(undefined);

  protected readonly upstreamURLForm = new FormGroup({
    upstreamUrl: this.fb.control('', Validators.required),
  });
  protected readonly upstreamURLFormLoading = signal(false);
  protected upstreamURLModalRef?: DialogRef;

  protected readonly upstreamAuthForm = new FormGroup({
    upstreamAuthType: this.fb.control<UpstreamAuthType | 'none'>('none', Validators.required),
    upstreamUsername: this.fb.control('', Validators.required),
    upstreamPassword: this.fb.control('', Validators.required),
  });
  protected readonly upstreamAuthFormLoading = signal(false);
  protected upstreamAuthModalRef?: DialogRef;

  constructor() {
    if (this.auth.isVendor()) {
      refreshInBackground(
        this.usersService.refresh(),
        this.customerOrganizationsService.refresh(),
        firstValueFrom(this.featureFlags.isServiceAccountsEnabled$).then((enabled) =>
          enabled ? this.serviceAccountsService.refresh() : undefined
        )
      );
    }
    this.upstreamAuthForm.controls.upstreamAuthType.valueChanges
      .pipe(startWith(this.upstreamAuthForm.controls.upstreamAuthType.value), takeUntilDestroyed())
      .subscribe((authType) => {
        if (authType === 'none') {
          this.upstreamAuthForm.controls.upstreamUsername.disable();
          this.upstreamAuthForm.controls.upstreamPassword.disable();
        } else {
          this.upstreamAuthForm.controls.upstreamUsername.enable();
          this.upstreamAuthForm.controls.upstreamPassword.enable();
        }
      });
  }

  protected readonly artifact = toSignal(
    this.route.params.pipe(
      map((params) => params['id']?.trim()),
      distinctUntilChanged(),
      switchMap((id) => this.artifacts.watch(id).pipe(catchError(() => of(undefined)))),
      map((artifact) => {
        if (artifact) {
          return {
            ...artifact,
            versions: (artifact.versions ?? []).map((v) => ({
              ...v,
              ...this.calcVersionDownloads(v),
            })),
          };
        }
        return undefined;
      })
    )
  );

  protected readonly versioningStrategyLabel = computed(() =>
    versioningStrategyLabel(this.artifact()?.versioningStrategy)
  );

  protected readonly canDeleteTags = computed(() => {
    const artifact = this.artifact();
    return !artifact?.upstreamUrl || artifact.versions.flatMap((v) => v.tags).length > 1;
  });

  /** The versions the list shows, each paired with the signature that covers it. */
  protected readonly listedVersions = computed(() => {
    const versions = this.artifact()?.versions;
    if (!versions) {
      return [];
    }

    const signatureVersionsByTag = new Map<string, (typeof versions)[number]>();
    for (const version of versions) {
      if (version.inferredType === 'signature') {
        for (const tag of version.tags) {
          signatureVersionsByTag.set(tag.name, version);
        }
      }
    }

    return versions
      .filter((version) => version.inferredType !== 'signature' && version.tags.length > 0)
      .map((version) => ({
        ...version,
        signatureVersion: signatureVersionsByTag.get(`sha256-${version.digest.substring(7)}`),
      }));
  });

  protected readonly searchControl = this.fb.control('');
  protected readonly search = toSignal(this.searchControl.valueChanges, {initialValue: ''});

  protected readonly matchingVersions = computed(() => {
    const search = this.search().toLowerCase();
    const versions = this.listedVersions();
    if (!search) {
      return versions;
    }
    return versions.filter(
      (version) =>
        version.digest.toLowerCase().includes(search) ||
        version.tags.some((tag) => tag.name.toLowerCase().includes(search))
    );
  });

  protected readonly pageSize = 25;

  protected readonly page = linkedSignal<{search: string; count: number}, number>({
    source: () => ({search: this.search(), count: this.matchingVersions().length}),
    computation: (source, previous) => {
      if (previous === undefined || previous.source.search !== source.search) {
        return 0;
      }
      const lastPage = Math.max(0, Math.ceil(source.count / this.pageSize) - 1);
      return Math.min(previous.value, lastPage);
    },
  });

  protected readonly pagedVersions = computed(() => {
    const start = this.page() * this.pageSize;
    return this.matchingVersions().slice(start, start + this.pageSize);
  });

  protected readonly org = resource({
    loader: () => firstValueFrom(this.organization.get()),
  });
  private readonly registryHost = resource({
    loader: () => firstValueFrom(this.contextService.getRegistryHost()),
  });

  protected readonly artifactUsage = computed(() => {
    const artifact = this.artifact();
    const version = this.listedVersions()[0];
    if (!artifact || !version) {
      return undefined;
    }
    const org = this.org.value();
    const registryHost = this.registryHost.value();
    const url = `${registryHost ?? 'REGISTRY_DOMAIN'}/${org?.slug ?? 'ORG_SLUG'}/${artifact.name}`;
    const plainHttp = location.protocol === 'http:' ? ' --plain-http' : '';
    switch (version.inferredType) {
      case 'helm-chart':
        return `helm install <release-name> oci://${url} --version ${version.tags[0].name}${plainHttp}`;
      case 'container-image':
        return `docker pull ${url}:${version.tags[0].name}`;
      default:
        return `oras pull ${url}:${version.tags[0].name}${plainHttp}`;
    }
  });

  protected calcVersionDownloads(version: TaggedArtifactVersion): HasDownloads {
    const downloadsTotal = version.tags.reduce(
      (sum, tag) => sum + (tag.downloads.downloadsTotal ?? 0),
      version.downloadsTotal ?? 0
    );
    const downloadedByUsers = Array.from(
      new Set<string>([
        ...(version.downloadedByUsers ?? []),
        ...version.tags.flatMap((t) => t.downloads.downloadedByUsers ?? []),
      ])
    );
    const downloadedByCustomerOrganizations = Array.from(
      new Set<string>([
        ...(version.downloadedByCustomerOrganizations ?? []),
        ...version.tags.flatMap((t) => t.downloads.downloadedByCustomerOrganizations ?? []),
      ])
    );
    return {
      downloadsTotal,
      downloadedByUsers,
      downloadedByUsersCount: downloadedByUsers.length,
      downloadedByCustomerOrganizations,
      downloadedByCustomerOrganizationsCount: downloadedByCustomerOrganizations.length,
    };
  }

  openUpstreamURLModal(artifact: ArtifactWithTags, templateRef: TemplateRef<unknown>) {
    this.upstreamURLForm.reset({upstreamUrl: artifact.upstreamUrl ?? ''});
    this.upstreamURLModalRef?.close();
    this.upstreamURLModalRef = this.overlay.showModal(templateRef);
  }

  async saveUpstreamURL(artifact: ArtifactWithTags) {
    this.upstreamURLForm.markAllAsTouched();
    if (this.upstreamURLForm.invalid) {
      return;
    }
    this.upstreamURLFormLoading.set(true);

    try {
      const {upstreamUrl} = this.upstreamURLForm.value;
      await lastValueFrom(this.artifacts.patchArtifact(artifact.id, {upstreamUrl: upstreamUrl || null}));
      this.toast.success('Upstream URL updated');
      this.upstreamURLModalRef?.close();
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) this.toast.error(msg);
    } finally {
      this.upstreamURLFormLoading.set(false);
    }
  }

  openUpstreamAuthModal(artifact: ArtifactWithTags, templateRef: TemplateRef<unknown>) {
    this.upstreamAuthForm.reset({
      upstreamAuthType: artifact.upstreamAuthType ?? 'none',
      upstreamUsername: '',
      upstreamPassword: '',
    });
    this.upstreamAuthModalRef?.close();
    this.upstreamAuthModalRef = this.overlay.showModal(templateRef);
  }

  async saveUpstreamAuth(artifact: ArtifactWithTags) {
    this.upstreamAuthForm.markAllAsTouched();
    if (this.upstreamAuthForm.invalid) {
      return;
    }
    this.upstreamAuthFormLoading.set(true);

    try {
      const {upstreamAuthType, upstreamUsername, upstreamPassword} = this.upstreamAuthForm.value;
      let auth: ArtifactUpstreamAuth | null = null;
      if (upstreamAuthType && upstreamAuthType !== 'none') {
        auth = {
          type: upstreamAuthType,
          username: upstreamUsername || undefined,
          password: upstreamPassword || undefined,
        };
      }
      await lastValueFrom(this.artifacts.patchArtifact(artifact.id, {auth}));
      this.toast.success('Upstream authentication updated');
      this.upstreamAuthModalRef?.close();
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) this.toast.error(msg);
    } finally {
      this.upstreamAuthFormLoading.set(false);
    }
  }

  public async uploadImage(data: ArtifactWithTags) {
    const fileId = await firstValueFrom(this.imageUploadService.showDialog({imageUrl: data.imageUrl}));
    if (!fileId || data.imageUrl?.includes(fileId)) {
      return;
    }
    await firstValueFrom(this.artifacts.patchImage(data.id!, fileId));
  }

  protected async updateTitleImage(artifact: ArtifactWithTags, fileId: string) {
    try {
      await firstValueFrom(this.artifacts.patchTitleImage(artifact.id, fileId));
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) this.toast.error(msg);
    }
  }

  protected async setFeatured(artifact: ArtifactWithTags, featured: boolean) {
    this.showDropdown.set(false);
    try {
      await firstValueFrom(this.artifacts.patchArtifact(artifact.id, {featured}));
      this.toast.success(featured ? 'Artifact is featured' : 'Artifact is no longer featured');
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) this.toast.error(msg);
    }
  }

  protected async updateVersioningStrategy(
    artifact: ArtifactWithTags,
    versioningStrategy: SelectableVersioningStrategy
  ) {
    this.savingVersioningStrategy.set(true);
    try {
      try {
        await firstValueFrom(this.artifacts.patchArtifact(artifact.id, {versioningStrategy}));
      } catch (e) {
        // A switch to semver that would delete tags is answered with a conflict naming them, until the request
        // confirms the deletion.
        if (!(e instanceof HttpErrorResponse && e.status === 409)) {
          throw e;
        }
        const confirmed = await firstValueFrom(
          this.overlay.confirm({
            message: {
              message: `Switch ${artifact.name} to semantic versioning?`,
              alert: {type: 'warning', message: getFormDisplayedError(e) ?? ''},
            },
          })
        );
        if (!confirmed) {
          return;
        }
        await firstValueFrom(
          this.artifacts.patchArtifact(artifact.id, {versioningStrategy, deleteNonSemverTags: true})
        );
      }
      this.toast.success('Versioning strategy has been updated');
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) this.toast.error(msg);
    } finally {
      this.savingVersioningStrategy.set(false);
    }
  }

  public deleteArtifact(artifact: ArtifactWithTags): void {
    this.overlay
      .confirm(
        `This will permanently delete ${artifact.name} and all its versions. Users will no longer be able to download this artifact. Are you sure?`
      )
      .pipe(
        filter((result) => result === true),
        switchMap(() => this.artifacts.deleteArtifact(artifact.id)),
        catchError((e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
          return NEVER;
        }),
        tap(() => this.toast.success('Artifact deleted successfully')),
        switchMap(() => this.router.navigate(['/registry']))
      )
      .subscribe();
  }

  public deleteArtifactTag(artifact: ArtifactWithTags, version: TaggedArtifactVersion, tagName: string): void {
    const digest = shortDigest(version.digest);
    const isLastTag = (artifact.versions ?? []).flatMap((v) => v.tags).length === 1;
    this.overlay
      .confirm({
        message: {
          message: `This will untag "${tagName}" from ${artifact.name}. Are you sure?`,
          alert: artifact.upstreamUrl
            ? {
                type: 'warning',
                message: `${artifact.name} is a pull-through cache, so the next sync restores "${tagName}" unless it has been removed from the upstream repository.`,
              }
            : isLastTag
              ? {
                  type: 'warning',
                  message: `Since this is the last tag of ${artifact.name}, the entire artifact including all its versions will be deleted as well. Users will no longer be able to download this artifact.`,
                }
              : version.tags.length > 1
                ? {
                    type: 'info',
                    message: `The digest ${digest} stays available under its other tags.`,
                  }
                : {
                    type: 'warning',
                    message: `Since this is its only tag, the digest ${digest} may be deleted as well, unless it is still referenced by a multi-arch index.`,
                  },
        },
      })
      .pipe(
        filter((result) => result === true),
        switchMap(() => this.artifacts.deleteArtifactTag(artifact, tagName)),
        catchError((e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
          return NEVER;
        }),
        switchMap(async ({artifactDeleted}) => {
          if (artifactDeleted) {
            this.toast.success(`Tag "${tagName}" and artifact ${artifact.name} deleted successfully`);
            await this.router.navigate(['/registry']);
          } else {
            this.toast.success(`Tag "${tagName}" removed successfully`);
          }
        })
      )
      .subscribe();
  }

  public setPublic(artifact: ArtifactWithTags, isPublic: boolean): void {
    this.overlay
      .confirm(
        isPublic
          ? {
              message: {
                message: `This will let anyone pull ${artifact.name} without credentials. Are you sure?`,
                alert: {
                  type: 'warning',
                  message: artifact.upstreamUrl
                    ? 'Every version and tag becomes readable to anyone who knows the name, entitlements no longer apply, and a pull that misses the cache is fetched from the upstream registry with the credentials stored here.'
                    : 'Every version and tag becomes readable to anyone who knows the name, and entitlements no longer apply.',
                },
              },
            }
          : `This will require credentials to pull ${artifact.name} again. Are you sure?`
      )
      .pipe(
        filter((result) => result === true),
        switchMap(() => this.artifacts.patchArtifact(artifact.id, {public: isPublic})),
        catchError((e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
          return NEVER;
        }),
        tap(() => this.toast.success(isPublic ? 'Artifact is now public' : 'Artifact is now private'))
      )
      .subscribe();
  }

  public syncArtifact(artifact: ArtifactWithTags): void {
    if (this.syncing()) return;
    this.syncing.set(true);
    this.syncSkippedTags.set(undefined);
    this.artifacts
      .syncArtifact(artifact.id)
      .pipe(
        catchError((e) => {
          const msg = getFormDisplayedError(e);
          if (msg) {
            this.toast.error(msg);
          }
          return NEVER;
        }),
        tap(({skippedTags = []}) => {
          this.toast.success('Sync completed');
          if (skippedTags.length > 0) {
            const listed = skippedTags.slice(0, listedSkippedTagsCount);
            this.syncSkippedTags.set({
              artifactId: artifact.id,
              count: skippedTags.length,
              listed: listed.join(', '),
              unlistedCount: skippedTags.length - listed.length,
            });
          }
        })
      )
      .subscribe({complete: () => this.syncing.set(false)});
  }

  protected showSignatureOverlay(version: TaggedArtifactVersion) {
    this.signatureOverlayDigest.set(version.digest);
  }

  protected hideSignatureOverlay() {
    this.signatureOverlayDigest.set(undefined);
  }
}
