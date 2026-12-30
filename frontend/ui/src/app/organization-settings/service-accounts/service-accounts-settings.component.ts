import {Component} from '@angular/core';
import {ServiceAccountsComponent} from '../../service-accounts/service-accounts.component';

@Component({
  selector: 'app-service-accounts-settings',
  templateUrl: './service-accounts-settings.component.html',
  imports: [ServiceAccountsComponent],
})
export class ServiceAccountsSettingsComponent {}
