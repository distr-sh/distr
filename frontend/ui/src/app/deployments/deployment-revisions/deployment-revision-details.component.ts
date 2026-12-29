import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, effect, inject, input} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {FormControl, ReactiveFormsModule} from '@angular/forms';
import {DeploymentRevisionTrigger, DeploymentTarget} from '@distr-sh/distr-sdk';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faCheck, faTriangleExclamation, faXmark} from '@fortawesome/free-solid-svg-icons';
import {fromBase64} from '../../../util/encoding';
import {AvatarComponent} from '../../components/avatar.component';
import {EditorComponent} from '../../components/editor.component';
import {AuthorService} from '../../services/author.service';
import {DeploymentRevisionWithForm} from '../../types/deployment-form';
import {DeploymentStatusBadgeComponent} from '../deployment-status-badge.component';
import {deploymentRevisionAuthor} from './deployment-revision-author';

const triggerLabels: Record<DeploymentRevisionTrigger, string> = {
  user: 'Manual',
  automatic_update: 'Automatic update',
  secret_change: 'Secret change',
  license_key_change: 'License key change',
};

@Component({
  selector: 'app-deployment-revision-details',
  templateUrl: './deployment-revision-details.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ReactiveFormsModule,
    EditorComponent,
    FaIconComponent,
    DatePipe,
    AvatarComponent,
    DeploymentStatusBadgeComponent,
  ],
})
export class DeploymentRevisionDetailsComponent {
  public readonly revision = input.required<DeploymentRevisionWithForm>();
  public readonly deploymentTarget = input.required<DeploymentTarget>();

  private readonly authorContext = toSignal(inject(AuthorService).getContext(), {initialValue: {}});
  protected readonly author = computed(() => deploymentRevisionAuthor(this.revision(), this.authorContext()));

  protected readonly faCheck = faCheck;
  protected readonly faXmark = faXmark;
  protected readonly faTriangleExclamation = faTriangleExclamation;

  protected readonly isKubernetes = computed(() => this.deploymentTarget().type === 'kubernetes');
  protected readonly triggerLabel = computed(() => triggerLabels[this.revision().trigger]);

  protected readonly valuesControl = new FormControl({value: '', disabled: true});
  protected readonly envControl = new FormControl({value: '', disabled: true});

  constructor() {
    effect(() => {
      const revision = this.revision();
      this.valuesControl.setValue(revision.valuesYaml ? fromBase64(revision.valuesYaml) : '');
      this.envControl.setValue(revision.envFileData ? fromBase64(revision.envFileData) : '');
    });
  }
}
