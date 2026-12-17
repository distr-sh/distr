import {ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal} from '@angular/core';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {DeploymentTarget} from '@distr-sh/distr-sdk';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faShip} from '@fortawesome/free-solid-svg-icons';
import {firstValueFrom} from 'rxjs';
import {fromBase64} from '../../util/encoding';
import {getFormDisplayedError} from '../../util/errors';
import {AlertComponent} from '../components/alert/alert.component';
import {ModalComponent} from '../components/modal/modal.component';
import {SpinnerComponent} from '../components/spinner/spinner.component';
import {ApplicationEntitlementsService} from '../services/application-entitlements.service';
import {ApplicationsService} from '../services/applications.service';
import {ArtifactEntitlementsService} from '../services/artifact-entitlements.service';
import {ArtifactsService} from '../services/artifacts.service';
import {AuthService} from '../services/auth.service';
import {DeploymentTargetsService} from '../services/deployment-targets.service';
import {FeatureFlagService} from '../services/feature-flag.service';
import {ToastService} from '../services/toast.service';
import {DeploymentWithForm} from '../types/deployment-form';
import {
  DeploymentFormComponent,
  DeploymentFormValue,
  mapToDeploymentRequest,
} from './deployment-form/deployment-form.component';

@Component({
  selector: 'app-deployment-modal',
  templateUrl: './deployment-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    DeploymentFormComponent,
    FaIconComponent,
    ReactiveFormsModule,
    SpinnerComponent,
    AlertComponent,
    ModalComponent,
  ],
})
export class DeploymentModalComponent {
  public readonly deploymentTarget = input.required<DeploymentTarget>();
  public readonly deployment = input<DeploymentWithForm>();
  public readonly versionId = input<string>();
  public readonly closed = output();

  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly deploymentTargets = inject(DeploymentTargetsService);
  private readonly applications = inject(ApplicationsService);
  private readonly applicationEntitlements = inject(ApplicationEntitlementsService);
  private readonly artifacts = inject(ArtifactsService);
  private readonly artifactEntitlements = inject(ArtifactEntitlementsService);
  private readonly featureFlags = inject(FeatureFlagService);

  protected readonly dataLoaded = signal(false);

  protected readonly customerManagedNoticeVisible = computed(
    () => this.deploymentTarget().customerOrganization !== undefined && this.auth.isVendor()
  );

  protected readonly deployForm = new FormControl<DeploymentFormValue | undefined>(undefined, Validators.required);
  /**
   * This is required because ngSubmit only works on forms with a form group attached
   */
  protected readonly deployFormWrapper = new FormGroup({deployment: this.deployForm});
  protected readonly loading = signal(false);

  protected readonly faShip = faShip;

  constructor() {
    this.refreshCachedLists();
    effect(() => {
      const deployment = this.deployment();
      this.deployForm.reset({
        deploymentId: deployment?.id,
        applicationId: deployment?.applicationId,
        applicationVersionId: this.versionId() ?? deployment?.applicationVersionId,
        applicationEntitlementId: deployment?.applicationEntitlementId,
        releaseName: deployment?.releaseName,
        valuesYaml: deployment?.valuesYaml ? fromBase64(deployment.valuesYaml) : undefined,
        swarmMode: deployment?.dockerType === 'swarm',
        envFileData: deployment?.envFileData ? fromBase64(deployment.envFileData) : undefined,
        automaticApplicationUpdatesEnabled: deployment?.automaticApplicationUpdatesEnabled ?? false,
        helmOptions: deployment?.helmOptions,
        configurationMode: deployment?.configurationMode,
      });
    });
  }

  private async refreshCachedLists() {
    try {
      const licensingEnabled = await firstValueFrom(this.featureFlags.isLicensingEnabled$);
      await Promise.all([
        this.applications.refresh(),
        ...(licensingEnabled ? [this.applicationEntitlements.refresh()] : []),
        ...(licensingEnabled && this.auth.isVendor()
          ? [this.artifacts.refresh(), this.artifactEntitlements.refresh()]
          : []),
      ]);
      this.dataLoaded.set(true);
    } catch (e) {
      const msg = getFormDisplayedError(e);
      if (msg) {
        this.toast.error(msg);
      }
      this.closed.emit();
    }
  }

  protected async saveDeployment() {
    this.deployForm.markAllAsTouched();
    if (this.deployForm.valid) {
      this.loading.set(true);
      const deployment = mapToDeploymentRequest(this.deployForm.value!, this.deploymentTarget().id!);
      try {
        await firstValueFrom(this.deploymentTargets.deploy(deployment));
        this.toast.success('Deployment saved successfully');
        this.closed.emit();
      } catch (e) {
        const msg = getFormDisplayedError(e);
        if (msg) {
          this.toast.error(msg);
        }
      } finally {
        this.loading.set(false);
      }
    }
  }
}
