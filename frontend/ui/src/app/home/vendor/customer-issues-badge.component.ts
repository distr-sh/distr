import {NgPlural, NgPluralCase} from '@angular/common';
import {Component, computed, input} from '@angular/core';
import {never} from '../../../util/exhaust';
import {BadgeVariant} from '../../components/badge';
import {VendorHomeCustomerIssue, VendorHomeCustomerIssueType} from './vendor-home';
import {countCustomerIssues} from './vendor-home-mappers';

@Component({
  selector: 'app-customer-issues-badge',
  imports: [NgPlural, NgPluralCase],
  host: {
    class: 'distr-badge shrink-0',
    '[class]': 'variantClass()',
  },
  template: `
    @if (issues().length > 1) {
      {{ count() }} issues
    } @else {
      @let issue = issues()[0];
      @switch (issue.type) {
        @case ('error') {
          <ng-container [ngPlural]="issue.count">
            <ng-template ngPluralCase="=1">Deployment error</ng-template>
            <ng-template ngPluralCase="other">{{ issue.count }} deployment errors</ng-template>
          </ng-container>
        }
        @case ('stale') {
          <ng-container [ngPlural]="issue.count">
            <ng-template ngPluralCase="=1">Stale deployment</ng-template>
            <ng-template ngPluralCase="other">{{ issue.count }} stale deployments</ng-template>
          </ng-container>
        }
        @case ('outdated') {
          Outdated
        }
        @case ('license_expired') {
          License expired
        }
        @case ('license_expiring') {
          License expiring
        }
        @case ('no_license') {
          No license
        }
        @case ('support') {
          <ng-container [ngPlural]="issue.count">
            <ng-template ngPluralCase="=1">Support request</ng-template>
            <ng-template ngPluralCase="other">{{ issue.count }} support requests</ng-template>
          </ng-container>
        }
      }
    }
  `,
})
export class CustomerIssuesBadgeComponent {
  /** Has at least one entry. */
  public readonly issues = input.required<VendorHomeCustomerIssue[]>();
  protected readonly count = computed(() => countCustomerIssues(this.issues()));
  protected readonly variantClass = computed(() =>
    this.issues().some((issue) => customerIssueVariant(issue.type) === 'error')
      ? 'distr-badge-error'
      : 'distr-badge-warning'
  );
}

function customerIssueVariant(type: VendorHomeCustomerIssueType): BadgeVariant {
  switch (type) {
    case 'error':
    case 'license_expired':
      return 'error';
    case 'stale':
    case 'outdated':
    case 'license_expiring':
    case 'no_license':
    case 'support':
      return 'warning';
    default:
      return never(type);
  }
}
