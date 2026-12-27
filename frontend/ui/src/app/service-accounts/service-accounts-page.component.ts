import {Component, inject} from '@angular/core';
import {PageComponent} from '../components/page.component';
import {AuthService} from '../services/auth.service';
import {ServiceAccountsComponent} from './service-accounts.component';

/** The service accounts of the customer organization the user is in. */
@Component({
  templateUrl: './service-accounts-page.component.html',
  imports: [PageComponent, ServiceAccountsComponent],
})
export class ServiceAccountsPageComponent {
  protected readonly customerOrganizationId = inject(AuthService).getClaims()?.c_org;
}
