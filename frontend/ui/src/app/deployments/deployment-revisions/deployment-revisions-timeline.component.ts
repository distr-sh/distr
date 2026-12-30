import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, input, output} from '@angular/core';
import {rxResource, toSignal} from '@angular/core/rxjs-interop';
import {} from '@distr-sh/distr-sdk';
import {IsStalePipe} from '../../../util/model';
import {AvatarComponent} from '../../components/avatar.component';
import {AuthorService} from '../../services/author.service';
import {DeploymentTargetsService} from '../../services/deployment-targets.service';
import {DeploymentRevisionWithForm} from '../../types/deployment-form';
import {DeploymentStatusBadgeComponent} from '../deployment-status-badge.component';
import {deploymentRevisionAuthor} from './deployment-revision-author';

@Component({
  selector: 'app-deployment-revisions-timeline',
  templateUrl: './deployment-revisions-timeline.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [DatePipe, AvatarComponent, IsStalePipe, DeploymentStatusBadgeComponent],
})
export class DeploymentRevisionsTimelineComponent {
  public readonly deploymentId = input.required<string>();
  public readonly currentRevisionId = input<string>();
  public readonly latestRevisionId = input<string>();
  public readonly revisionSelected = output<DeploymentRevisionWithForm>();

  private readonly deploymentTargets = inject(DeploymentTargetsService);
  private readonly authorContext = toSignal(inject(AuthorService).getContext(), {initialValue: {}});

  protected readonly revisionsResource = rxResource({
    params: () => ({deploymentId: this.deploymentId()}),
    stream: ({params}) => this.deploymentTargets.getRevisions(params.deploymentId),
  });

  protected readonly items = computed(() => {
    const authorContext = this.authorContext();
    const revisions = this.revisionsResource.hasValue() ? this.revisionsResource.value() : [];
    return revisions.map((revision) => ({revision, author: deploymentRevisionAuthor(revision, authorContext)}));
  });
}
