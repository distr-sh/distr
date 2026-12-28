import {DatePipe} from '@angular/common';
import {Component, computed, effect, inject, input, signal, TemplateRef, viewChild} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faPlus, faTrash} from '@fortawesome/free-solid-svg-icons';
import dayjs from 'dayjs';
import {firstValueFrom, startWith, switchMap} from 'rxjs';
import {RelativeDatePipe} from '../../util/dates';
import {getFormDisplayedError} from '../../util/errors';
import {OrganizationKind} from '../../util/organization-kind';
import {AccessTokenExpirationsComponent} from '../access-tokens/access-token-expirations.component';
import {ACCESS_TOKEN_SCOPES_DOCS_URL} from '../access-tokens/access-token-scopes';
import {AccessTokenScopesInputComponent} from '../access-tokens/access-token-scopes-input.component';
import {AccessTokenScopesSummaryComponent} from '../access-tokens/access-token-scopes-summary.component';
import {DrawerComponent} from '../components/drawer/drawer.component';
import {
  EXPIRES_AT_DATE_FORMAT,
  ExpiresAtPickerComponent,
} from '../components/expires-at-picker/expires-at-picker.component';
import {SearchBarComponent} from '../components/search-bar.component';
import {SpinnerComponent} from '../components/spinner/spinner.component';
import {AutotrimDirective} from '../directives/autotrim.directive';
import {ClickableRowDirective} from '../directives/clickable-row.directive';
import {AuthService} from '../services/auth.service';
import {CreatedAccessTokenStore} from '../services/created-access-token.service';
import {DialogRef, OverlayService} from '../services/overlay.service';
import {ServiceAccountsService} from '../services/service-accounts.service';
import {ToastService} from '../services/toast.service';
import {AccessTokenScope} from '../types/access-token';
import {customerFeatureRequiredMessage} from '../types/customer-features';
import {ServiceAccount} from '../types/service-account';
import {deleteServiceAccountConfirm} from './delete-service-account-confirm';

@Component({
  selector: 'app-service-accounts',
  imports: [
    AccessTokenExpirationsComponent,
    AccessTokenScopesInputComponent,
    AccessTokenScopesSummaryComponent,
    AutotrimDirective,
    ClickableRowDirective,
    DatePipe,
    DrawerComponent,
    ExpiresAtPickerComponent,
    FaIconComponent,
    ReactiveFormsModule,
    RelativeDatePipe,
    SearchBarComponent,
    SpinnerComponent,
  ],
  templateUrl: './service-accounts.component.html',
  host: {class: 'block', '[hidden]': 'isHidden()'},
})
export class ServiceAccountsComponent {
  /** The customer the service accounts belong to. Without one, they are the vendor's own. */
  public readonly customerOrganizationId = input<string>();
  /** Blocks creating service accounts for a customer that lacks the feature, and hides the component unless it has some. */
  public readonly customerFeatureDisabled = input(false);

  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;
  protected readonly scopesDocsUrl = ACCESS_TOKEN_SCOPES_DOCS_URL;

  private readonly serviceAccountsService = inject(ServiceAccountsService);
  private readonly overlay = inject(OverlayService);
  private readonly toast = inject(ToastService);
  private readonly createdTokens = inject(CreatedAccessTokenStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly canEdit = inject(AuthService).hasRole('admin');
  protected readonly organizationKind = computed<OrganizationKind>(() =>
    this.customerOrganizationId() ? 'customer' : 'vendor'
  );

  protected readonly serviceAccounts = toSignal(
    toObservable(this.customerOrganizationId).pipe(
      switchMap((customerOrganizationId) =>
        // The list of another customer must not stay on screen while this one loads.
        this.serviceAccountsService.list(customerOrganizationId).pipe(startWith(undefined))
      )
    )
  );
  protected readonly loaded = computed(() => this.serviceAccounts() !== undefined);

  protected readonly createBlockedReason = computed(() =>
    this.customerFeatureDisabled() ? customerFeatureRequiredMessage(['service_accounts']) : undefined
  );
  protected readonly isHidden = computed(() => this.customerFeatureDisabled() && !this.serviceAccounts()?.length);

  protected readonly searchControl = new FormControl('', {nonNullable: true});
  private readonly search = toSignal(this.searchControl.valueChanges, {initialValue: ''});
  protected readonly filteredServiceAccounts = computed(() => {
    const search = this.search().toLowerCase();
    return this.serviceAccounts()?.filter((it) => `${it.name} ${it.accessToken.keyId}`.toLowerCase().includes(search));
  });

  private drawer?: DialogRef;

  private readonly createDrawer = viewChild.required<TemplateRef<unknown>>('createDrawer');
  protected readonly createForm = new FormGroup({
    name: new FormControl('', {nonNullable: true, validators: Validators.required}),
    expiresAt: new FormControl('', {nonNullable: true}),
    scopes: new FormControl<AccessTokenScope[]>([], {nonNullable: true, validators: Validators.required}),
  });
  protected readonly creating = signal(false);

  constructor() {
    effect(() => this.refresh());
  }

  private async refresh() {
    try {
      await this.serviceAccountsService.refresh(this.customerOrganizationId());
    } catch (e) {
      this.showError(e);
    }
  }

  protected showCreateDrawer() {
    this.createForm.reset({name: '', expiresAt: dayjs().add(30, 'day').format(EXPIRES_AT_DATE_FORMAT), scopes: []});
    this.drawer = this.overlay.showDrawer(this.createDrawer());
  }

  protected async create() {
    this.creating.set(true);
    const {name, expiresAt, scopes} = this.createForm.getRawValue();
    try {
      const {id, accessToken, key} = await firstValueFrom(
        this.serviceAccountsService.create({
          name,
          customerOrganizationId: this.customerOrganizationId(),
          expiresAt: expiresAt ? dayjs(expiresAt).toDate() : undefined,
          scopes,
        })
      );
      this.toast.success('service account created');
      await this.hideDrawer();
      // The key is handed over out of band because the server never returns it again.
      this.createdTokens.put({...accessToken, key});
      await this.router.navigate([id], {relativeTo: this.route});
    } catch (e) {
      this.showError(e);
    } finally {
      this.creating.set(false);
    }
  }

  protected async hideDrawer() {
    await this.drawer?.dismiss();
  }

  protected async delete(serviceAccount: ServiceAccount) {
    if (!(await firstValueFrom(this.overlay.confirm(deleteServiceAccountConfirm(serviceAccount))))) {
      return;
    }
    try {
      await firstValueFrom(this.serviceAccountsService.delete(serviceAccount));
      this.toast.success('service account deleted');
    } catch (e) {
      this.showError(e);
    }
  }

  private showError(e: unknown) {
    const message = getFormDisplayedError(e);
    if (message) {
      this.toast.error(message);
    }
  }
}
