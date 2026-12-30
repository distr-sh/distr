import {DatePipe} from '@angular/common';
import {Component, computed, effect, inject, signal} from '@angular/core';
import {rxResource, toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router} from '@angular/router';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faTrash} from '@fortawesome/free-solid-svg-icons';
import {catchError, firstValueFrom, Observable, of, tap} from 'rxjs';
import {getFormDisplayedError} from '../../util/errors';
import {UserRoleLabelPipe} from '../../util/user-role';
import {AlertComponent} from '../components/alert/alert.component';
import {InlineEditComponent} from '../components/inline-edit.component';
import {PageComponent} from '../components/page.component';
import {AccessTokensService} from '../services/access-tokens.service';
import {AuthService} from '../services/auth.service';
import {CreatedAccessTokenStore} from '../services/created-access-token.service';
import {OverlayService} from '../services/overlay.service';
import {ToastService} from '../services/toast.service';
import {AccessToken, AccessTokenWithKey, PatchAccessTokenRequest} from '../types/access-token';
import {accessTokenCredentials} from './access-token-credentials';
import {AccessTokenCredentialsComponent} from './access-token-credentials.component';
import {accessTokenName} from './access-token-name';
import {ACCESS_TOKEN_SCOPES_DOCS_URL, accessTokenRole} from './access-token-scopes';
import {AccessTokenScopesFormComponent} from './access-token-scopes-form.component';

@Component({
  selector: 'app-access-token-detail',
  imports: [
    FaIconComponent,
    DatePipe,
    InlineEditComponent,
    PageComponent,
    AlertComponent,
    AccessTokenCredentialsComponent,
    AccessTokenScopesFormComponent,
    UserRoleLabelPipe,
  ],
  templateUrl: './access-token-detail.component.html',
})
export class AccessTokenDetailComponent {
  protected readonly faTrash = faTrash;
  protected readonly scopesDocsUrl = ACCESS_TOKEN_SCOPES_DOCS_URL;

  protected readonly accessTokensService = inject(AccessTokensService);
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

  protected readonly organizationKind = this.auth.getOrganizationKind();
  protected readonly currentUserRole = computed(() => this.auth.getClaims()?.role);
  protected readonly hasLowerRole = computed(
    () => accessTokenRole(this.token()?.userRole, this.currentUserRole()) !== this.currentUserRole()
  );
  protected readonly createdToken = signal<AccessTokenWithKey | null>(null);
  protected readonly savingLabel = signal(false);

  constructor() {
    // The router reuses this component for a sibling token, so the token a create handed over
    // belongs to the id that was current when it was stored and to no other.
    effect(() => {
      const id = this.tokenId();
      this.createdToken.set(id ? this.createdTokens.take(id) : null);
    });
  }

  protected reload() {
    this.accessTokens.reload();
  }

  protected onScopesUpdated(updated: AccessToken) {
    this.accessTokens.update((tokens) => tokens?.map((token) => (token.id === updated.id ? updated : token)));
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

  public async deleteAccessToken() {
    const token = this.token();
    const expired = !!token && accessTokenCredentials(token).every((credential) => credential.expired);
    if (!expired && !(await firstValueFrom(this.overlay.confirm(`Really delete token '${this.name()}'?`)))) {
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

  private showError(e: unknown) {
    const message = getFormDisplayedError(e);
    if (message) {
      this.toast.error(message);
    }
  }
}
