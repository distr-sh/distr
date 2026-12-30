import {DatePipe} from '@angular/common';
import {Component, computed, input} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faCircleExclamation} from '@fortawesome/free-solid-svg-icons';
import {AccessToken} from '../types/access-token';
import {accessTokenCredentials} from './access-token-credentials';

/** Lists when each credential of an access token expires. */
@Component({
  selector: 'app-access-token-expirations',
  imports: [DatePipe, FaIconComponent],
  template: `
    @for (credential of credentials(); track credential.label) {
      @if (credential.expiresAt; as d) {
        <span [title]="d | date: 'medium'">{{ d | date: 'shortDate' }}</span>
        @if (credential.expired) {
          <span class="distr-badge distr-badge-error ml-1">
            <fa-icon [icon]="faCircleExclamation" />
            Expired
          </span>
        }
      } @else {
        never
      }
      @if (!$last) {
        <span>,&nbsp;</span>
      }
    }
  `,
})
export class AccessTokenExpirationsComponent {
  protected readonly faCircleExclamation = faCircleExclamation;

  public readonly token = input.required<AccessToken>();
  protected readonly credentials = computed(() => accessTokenCredentials(this.token()));
}
