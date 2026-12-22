import {DatePipe} from '@angular/common';
import {Component, computed, effect, inject, signal, TemplateRef} from '@angular/core';
import {rxResource, toSignal} from '@angular/core/rxjs-interop';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {ActivatedRoute, Router} from '@angular/router';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faCircleExclamation, faPlus, faTrash, faTriangleExclamation} from '@fortawesome/free-solid-svg-icons';
import dayjs from 'dayjs';
import {catchError, firstValueFrom, Observable, of, tap} from 'rxjs';
import {isExpired, RelativeDatePipe} from '../../util/dates';
import {getFormDisplayedError} from '../../util/errors';
import {UserRoleLabelPipe} from '../../util/user-role';
import {AlertComponent} from '../components/alert/alert.component';
import {CreatedAccessTokenComponent} from '../components/created-access-token.component';
import {
  EXPIRES_AT_DATE_FORMAT,
  ExpiresAtPickerComponent,
} from '../components/expires-at-picker/expires-at-picker.component';
import {InlineEditComponent} from '../components/inline-edit.component';
import {ModalComponent} from '../components/modal/modal.component';
import {PageComponent} from '../components/page.component';
import {AccessTokensService} from '../services/access-tokens.service';
import {AuthService} from '../services/auth.service';
import {CreatedAccessTokenStore} from '../services/created-access-token.service';
import {DialogRef, OverlayService} from '../services/overlay.service';
import {ToastService} from '../services/toast.service';
import {
  AccessToken,
  AccessTokenScope,
  AccessTokenSecretSlot,
  AccessTokenWithKey,
  PatchAccessTokenRequest,
} from '../types/access-token';
import {accessTokenName} from './access-token-name';
import {
  ACCESS_TOKEN_SCOPES_DOCS_URL,
  accessTokenRole,
  accessTokenScopeOptions,
  effectiveAccessTokenScopes,
} from './access-token-scopes';
import {AccessTokenScopesInputComponent} from './access-token-scopes-input.component';

// One credential of an access token: a secret in one of the two slots, or the key itself while it
// still authenticates on its own. The prefix is per credential, since a legacy key is shown in the
// hex encoding it was issued in and a secret in the one the current format uses.
interface CredentialRow {
  slot?: AccessTokenSecretSlot;
  label: string;
  keyId: string;
  createdAt: string;
  expiresAt?: string;
  lastUsedAt?: string;
  expired: boolean;
}

@Component({
  selector: 'app-access-token-detail',
  imports: [
    FaIconComponent,
    DatePipe,
    ReactiveFormsModule,
    RelativeDatePipe,
    CreatedAccessTokenComponent,
    ExpiresAtPickerComponent,
    InlineEditComponent,
    PageComponent,
    AlertComponent,
    ModalComponent,
    AccessTokenScopesInputComponent,
    UserRoleLabelPipe,
  ],
  templateUrl: './access-token-detail.component.html',
})
export class AccessTokenDetailComponent {
  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;
  protected readonly faCircleExclamation = faCircleExclamation;
  protected readonly faTriangleExclamation = faTriangleExclamation;
  protected readonly scopesDocsUrl = ACCESS_TOKEN_SCOPES_DOCS_URL;

  private readonly accessTokensService = inject(AccessTokensService);
  private readonly auth = inject(AuthService);
  private readonly overlay = inject(OverlayService);
  private readonly toast = inject(ToastService);
  private readonly createdTokens = inject(CreatedAccessTokenStore);
  private readonly router = inject(Router);
  private readonly routeParams = toSignal(inject(ActivatedRoute).params);

  private readonly accessTokens = rxResource({stream: () => this.accessTokensService.list()});

  protected readonly loading = computed(() => this.accessTokens.isLoading());
  protected readonly tokenId = computed(() => this.routeParams()?.['accessTokenId'] as string | undefined);
  protected readonly token = computed(() => (this.accessTokens.value() ?? []).find((t) => t.id === this.tokenId()));
  protected readonly name = computed(() => {
    const token = this.token();
    return token ? accessTokenName(token) : '';
  });
  protected readonly credentials = computed<CredentialRow[]>(() => {
    const token = this.token();
    if (!token) {
      return [];
    }
    const rows: CredentialRow[] = [];
    if (token.legacyKey) {
      rows.push({
        label: 'Legacy',
        keyId: token.legacyKey.keyId,
        createdAt: token.legacyKey.createdAt,
        expiresAt: token.legacyKey.expiresAt,
        lastUsedAt: token.legacyKey.lastUsedAt,
        expired: isExpired(token.legacyKey),
      });
    }
    for (const secret of token.secrets) {
      rows.push({
        slot: secret.slot,
        label: `Token ${secret.slot}`,
        keyId: token.keyId,
        createdAt: secret.createdAt,
        expiresAt: secret.expiresAt,
        lastUsedAt: secret.lastUsedAt,
        expired: isExpired(secret),
      });
    }
    return rows;
  });
  // The key of a token issued before secrets existed keeps authenticating until it is deleted, so
  // adding a secret migrates such a token without cutting off whatever holds the old one.
  protected readonly legacy = computed(() => this.token()?.legacyKey !== undefined);
  protected readonly canCreateSecret = computed(() => this.credentials().length < 2);
  protected readonly canDeleteCredential = computed(() => this.credentials().length > 1);
  private readonly expired = computed(() => this.credentials().every((credential) => credential.expired));

  protected readonly currentUserRole = computed(() => this.auth.getClaims()?.role);
  private readonly tokenRole = computed(() => accessTokenRole(this.token()?.userRole, this.currentUserRole()));
  protected readonly hasLowerRole = computed(() => this.tokenRole() !== this.currentUserRole());
  // Only what the token can do under a role it was created with, since saving the scopes removes that role.
  private readonly savedScopes = computed(
    () => {
      const token = this.token();
      const options = accessTokenScopeOptions(this.auth.getOrganizationKind(), this.tokenRole());
      return {tokenId: token?.id, scopes: effectiveAccessTokenScopes(options, token?.scopes ?? [])};
    },
    // Saving the label reloads the token, which must not discard a selection that is not saved yet.
    {equal: (a, b) => a.tokenId === b.tokenId && a.scopes.join() === b.scopes.join()}
  );
  protected readonly createdToken = signal<AccessTokenWithKey | null>(null);
  protected readonly savingLabel = signal(false);

  protected readonly secretForm = new FormGroup({expiresAt: new FormControl('', {nonNullable: true})});
  protected readonly secretFormLoading = signal(false);
  private secretModal: DialogRef<void> | null = null;

  protected readonly scopesControl = new FormControl<AccessTokenScope[]>([], {
    nonNullable: true,
    validators: Validators.required,
  });
  protected readonly savingScopes = signal(false);

  constructor() {
    // The router reuses this component for a sibling token, so the token a create handed over
    // belongs to the id that was current when it was stored and to no other.
    effect(() => {
      const id = this.tokenId();
      this.createdToken.set(id ? this.createdTokens.take(id) : null);
    });
    effect(() => this.scopesControl.reset(this.savedScopes().scopes));
  }

  public async saveScopes() {
    this.savingScopes.set(true);
    this.scopesControl.disable();
    try {
      const updated = await firstValueFrom(
        this.accessTokensService.updateScopes(this.tokenId()!, {scopes: this.scopesControl.value})
      );
      this.accessTokens.update((tokens) => tokens?.map((token) => (token.id === updated.id ? updated : token)));
      this.scopesControl.markAsPristine();
      this.toast.success('scopes updated');
    } catch (e) {
      this.showError(e);
    } finally {
      this.scopesControl.enable();
      this.savingScopes.set(false);
    }
  }

  public async saveLabel(label: string) {
    this.savingLabel.set(true);
    try {
      await firstValueFrom(this.patch({label}));
    } finally {
      this.savingLabel.set(false);
    }
  }

  private patch(request: PatchAccessTokenRequest): Observable<AccessToken | null> {
    return this.accessTokensService.patch(this.tokenId()!, request).pipe(
      catchError((e) => {
        this.showError(e);
        return of(null);
      }),
      tap((updated) => {
        if (updated) {
          this.toast.success('token updated');
        }
        // Reload either way, so that a rejected change is replaced by what the server still has
        // instead of staying on screen.
        this.accessTokens.reload();
      })
    );
  }

  public openSecretModal(template: TemplateRef<unknown>) {
    this.secretForm.reset({expiresAt: dayjs().add(30, 'day').format(EXPIRES_AT_DATE_FORMAT)});
    this.secretModal = this.overlay.showModal(template);
  }

  public closeSecretModal() {
    this.secretModal?.dismiss();
  }

  public async createSecret() {
    this.secretFormLoading.set(true);
    const {expiresAt} = this.secretForm.value;
    try {
      const created = await firstValueFrom(
        this.accessTokensService.createSecret(this.tokenId()!, {
          // The picker works in local dates, and new Date() would read one as UTC midnight, which
          // moves the day for everyone west of it.
          expiresAt: expiresAt ? dayjs(expiresAt).toDate() : undefined,
        })
      );
      this.closeSecretModal();
      this.createdToken.set(created);
      this.toast.success('token added');
      this.accessTokens.reload();
    } catch (e) {
      this.showError(e);
    } finally {
      this.secretFormLoading.set(false);
    }
  }

  public async deleteAccessToken() {
    if (!this.expired() && !(await firstValueFrom(this.overlay.confirm(`Really delete token '${this.name()}'?`)))) {
      return;
    }
    try {
      await firstValueFrom(this.accessTokensService.delete(this.tokenId()!));
      this.toast.success('Access Token deleted');
      await this.router.navigate(['/', 'settings', 'access-tokens']);
    } catch (e) {
      this.showError(e);
    }
  }

  public async deleteCredential(credential: CredentialRow) {
    if (!credential.expired) {
      const confirmation =
        `Really delete ${credential.slot ? `token ${credential.slot}` : 'the legacy token'} of ` +
        `'${this.name()}'? Everything that still authenticates with it stops working.`;
      if (!(await firstValueFrom(this.overlay.confirm(confirmation)))) {
        return;
      }
    }
    try {
      const id = this.tokenId()!;
      await firstValueFrom(
        credential.slot
          ? this.accessTokensService.deleteSecret(id, credential.slot)
          : this.accessTokensService.deleteLegacyKey(id)
      );
      this.toast.success('token deleted');
      // The token on screen may be the one that was deleted, and it no longer works.
      this.createdToken.set(null);
      this.accessTokens.reload();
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
