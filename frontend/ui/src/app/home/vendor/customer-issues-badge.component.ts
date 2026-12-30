import {Component, computed, input} from '@angular/core';
import {never} from '../../../util/exhaust';
import {VendorHomeCustomerIssue} from './vendor-home';
import {customerIssuesVariant} from './vendor-home-mappers';

@Component({
  selector: 'app-customer-issues-badge',
  host: {
    class: 'distr-badge shrink-0',
    '[class]': 'variantClass()',
    '[attr.title]': 'title()',
  },
  template: `{{ label() }}`,
})
export class CustomerIssuesBadgeComponent {
  /** Has at least one entry. */
  public readonly issues = input.required<VendorHomeCustomerIssue[]>();
  private readonly issueLabels = computed(() => this.issues().map(customerIssueLabel));
  protected readonly label = computed(() =>
    this.issueLabels().length > 1 ? 'Multiple issues' : this.issueLabels()[0]
  );
  protected readonly title = computed(() => (this.issueLabels().length > 1 ? this.issueLabels().join('\n') : null));
  protected readonly variantClass = computed(() =>
    customerIssuesVariant(this.issues()) === 'error' ? 'distr-badge-error' : 'distr-badge-warning'
  );
}

function customerIssueLabel({type, count}: VendorHomeCustomerIssue): string {
  switch (type) {
    case 'error':
      return count === 1 ? 'Deployment error' : `${count} deployment errors`;
    case 'stale':
      return count === 1 ? 'Stale deployment' : `${count} stale deployments`;
    case 'outdated':
      return 'Outdated';
    case 'expired':
      return 'License expired';
    case 'expiring':
      return 'License expiring';
    case 'no_license':
      return 'No license';
    case 'support':
      return count === 1 ? 'Support request' : `${count} support requests`;
    default:
      return never(type);
  }
}
