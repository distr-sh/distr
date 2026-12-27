import {Component, computed, inject} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute} from '@angular/router';
import {EMPTY} from 'rxjs';
import {ServiceAccountsComponent} from '../../../service-accounts/service-accounts.component';
import {CustomerOrganizationsService} from '../../../services/customer-organizations.service';
import {CustomerFeatureDisabledAlertComponent} from './customer-feature-disabled-alert.component';

@Component({
  templateUrl: './customer-service-accounts-tab.component.html',
  imports: [CustomerFeatureDisabledAlertComponent, ServiceAccountsComponent],
  host: {class: 'flex flex-col gap-4'},
})
export class CustomerServiceAccountsTabComponent {
  private readonly parentParams = toSignal(inject(ActivatedRoute).parent?.params ?? EMPTY);
  private readonly customerOrganizationId = computed(
    () => this.parentParams()?.['customerOrganizationId'] as string | undefined
  );

  private readonly customerOrganizations = toSignal(inject(CustomerOrganizationsService).getCustomerOrganizations());
  protected readonly customerOrganization = computed(() =>
    this.customerOrganizations()?.find((it) => it.id === this.customerOrganizationId())
  );
  protected readonly isServiceAccountsDisabled = computed(() => {
    const customer = this.customerOrganization();
    return customer !== undefined && !customer.features.includes('service_accounts');
  });
}
