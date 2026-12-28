import {DatePipe} from '@angular/common';
import {Component, computed, effect, inject, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faTrash} from '@fortawesome/free-solid-svg-icons';
import {firstValueFrom, map, of, startWith, switchMap} from 'rxjs';
import {getFormDisplayedError} from '../../util/errors';
import {OrganizationKind} from '../../util/organization-kind';
import {refreshInBackground} from '../../util/refresh';
import {AccessTokenCredentialsComponent} from '../access-tokens/access-token-credentials.component';
import {ACCESS_TOKEN_SCOPES_DOCS_URL} from '../access-tokens/access-token-scopes';
import {AccessTokenScopesFormComponent} from '../access-tokens/access-token-scopes-form.component';
import {CustomerFeatureDisabledAlertComponent} from '../components/customer-organizations/detail/customer-feature-disabled-alert.component';
import {InlineEditComponent} from '../components/inline-edit.component';
import {PageComponent} from '../components/page.component';
import {SpinnerComponent} from '../components/spinner/spinner.component';
import {AuthService} from '../services/auth.service';
import {CreatedAccessTokenStore} from '../services/created-access-token.service';
import {CustomerOrganizationsService} from '../services/customer-organizations.service';
import {OverlayService} from '../services/overlay.service';
import {ServiceAccountsService} from '../services/service-accounts.service';
import {ToastService} from '../services/toast.service';
import {AccessTokenWithKey} from '../types/access-token';
import {ServiceAccount} from '../types/service-account';
import {deleteServiceAccountConfirm} from './delete-service-account-confirm';

@Component({
  selector: 'app-service-account-detail',
  imports: [
    AccessTokenCredentialsComponent,
    AccessTokenScopesFormComponent,
    CustomerFeatureDisabledAlertComponent,
    DatePipe,
    FaIconComponent,
    InlineEditComponent,
    PageComponent,
    RouterLink,
    SpinnerComponent,
  ],
  templateUrl: './service-account-detail.component.html',
})
export class ServiceAccountDetailComponent {
  protected readonly faTrash = faTrash;
  protected readonly scopesDocsUrl = ACCESS_TOKEN_SCOPES_DOCS_URL;

  protected readonly serviceAccountsService = inject(ServiceAccountsService);
  private readonly customerOrganizationsService = inject(CustomerOrganizationsService);
  private readonly auth = inject(AuthService);
  private readonly overlay = inject(OverlayService);
  private readonly toast = inject(ToastService);
  private readonly createdTokens = inject(CreatedAccessTokenStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly routeParams = toSignal(this.route.params);

  private readonly serviceAccountId = computed(() => this.routeParams()?.['serviceAccountId'] as string | undefined);
  // Only in the URL when a vendor or partner looks at the service account of a customer.
  private readonly managedCustomerId = computed(
    () => this.routeParams()?.['customerOrganizationId'] as string | undefined
  );
  private readonly customerOrganizationId = computed(() => this.managedCustomerId() ?? this.auth.getClaims()?.c_org);
  protected readonly organizationKind = computed<OrganizationKind>(() =>
    this.customerOrganizationId() ? 'customer' : 'vendor'
  );

  protected readonly managedCustomer = toSignal(
    toObservable(this.managedCustomerId).pipe(
      switchMap((id) =>
        id
          ? this.customerOrganizationsService
              .getCustomerOrganizations()
              .pipe(map((customers) => customers.find((it) => it.id === id)))
          : of(undefined)
      )
    )
  );
  protected readonly isCustomerFeatureDisabled = computed(() => {
    const customer = this.managedCustomer();
    return customer !== undefined && !customer.features.includes('service_accounts');
  });

  private readonly serviceAccounts = toSignal(
    toObservable(this.customerOrganizationId).pipe(
      switchMap((id) => this.serviceAccountsService.list(id).pipe(startWith(undefined)))
    )
  );
  protected readonly serviceAccount = computed(() =>
    this.serviceAccounts()?.find((it) => it.id === this.serviceAccountId())
  );
  private readonly tokenId = computed(() => this.serviceAccount()?.accessToken.id);

  protected readonly loading = signal(true);
  protected readonly createdToken = signal<AccessTokenWithKey | null>(null);
  protected readonly savingName = signal(false);

  constructor() {
    refreshInBackground(
      Promise.all([
        this.serviceAccountsService.refresh(this.customerOrganizationId()),
        this.managedCustomerId() ? this.customerOrganizationsService.refresh() : undefined,
      ]).finally(() => this.loading.set(false))
    );
    // Follows the id of the token instead of the service account, which changes with every refresh
    // while the key still has to stay on screen.
    effect(() => {
      const id = this.tokenId();
      this.createdToken.set(id ? this.createdTokens.take(id) : null);
    });
  }

  protected async refresh() {
    try {
      await this.serviceAccountsService.refresh(this.customerOrganizationId());
    } catch (e) {
      this.showError(e);
    }
  }

  protected async rename(serviceAccount: ServiceAccount, name: string) {
    this.savingName.set(true);
    try {
      await firstValueFrom(this.serviceAccountsService.patch(serviceAccount.id, {name}));
      this.toast.success('service account updated');
    } catch (e) {
      this.showError(e);
    } finally {
      this.savingName.set(false);
    }
  }

  protected async delete(serviceAccount: ServiceAccount) {
    if (!(await firstValueFrom(this.overlay.confirm(deleteServiceAccountConfirm(serviceAccount))))) {
      return;
    }
    // Deleting removes it from the list, which would show it as missing until the navigation is done.
    this.loading.set(true);
    try {
      await firstValueFrom(this.serviceAccountsService.delete(serviceAccount));
      this.toast.success('service account deleted');
      await this.router.navigate(['..'], {relativeTo: this.route});
    } catch (e) {
      this.showError(e);
      this.loading.set(false);
    }
  }

  private showError(e: unknown) {
    const message = getFormDisplayedError(e);
    if (message) {
      this.toast.error(message);
    }
  }
}
