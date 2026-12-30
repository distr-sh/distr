import {Component, computed, effect, inject, input, output, signal} from '@angular/core';
import {FormControl, ReactiveFormsModule, Validators} from '@angular/forms';
import {UserRole} from '@distr-sh/distr-sdk';
import {firstValueFrom} from 'rxjs';
import {getFormDisplayedError} from '../../util/errors';
import {OrganizationKind} from '../../util/organization-kind';
import {AccessTokenManagementService} from '../services/access-tokens.service';
import {ToastService} from '../services/toast.service';
import {AccessToken, AccessTokenScope} from '../types/access-token';
import {accessTokenRole, accessTokenScopeOptions, effectiveAccessTokenScopes} from './access-token-scopes';
import {AccessTokenScopesInputComponent} from './access-token-scopes-input.component';

@Component({
  selector: 'app-access-token-scopes-form',
  imports: [ReactiveFormsModule, AccessTokenScopesInputComponent],
  templateUrl: './access-token-scopes-form.component.html',
  host: {class: 'block'},
})
export class AccessTokenScopesFormComponent {
  private readonly toast = inject(ToastService);

  public readonly service = input.required<AccessTokenManagementService>();
  /** The id the service knows the token by. */
  public readonly resourceId = input.required<string>();
  public readonly token = input.required<AccessToken>();
  /** The kind of organization the token acts in, which is not the viewer's for a token of a customer. */
  public readonly organizationKind = input.required<OrganizationKind>();
  /** The role of the token's owner. */
  public readonly role = input.required<UserRole | undefined>();
  public readonly updated = output<AccessToken>();

  // Only what the token can do under a role it was created with, since saving the scopes removes that role.
  private readonly savedScopes = computed(
    () => {
      const token = this.token();
      const options = accessTokenScopeOptions(this.organizationKind(), accessTokenRole(token.userRole, this.role()));
      return {tokenId: token.id, scopes: effectiveAccessTokenScopes(options, token.scopes)};
    },
    // Any other change reloads the token as well, which must not discard a selection that is not saved yet.
    {equal: (a, b) => a.tokenId === b.tokenId && a.scopes.join() === b.scopes.join()}
  );

  protected readonly scopesControl = new FormControl<AccessTokenScope[]>([], {
    nonNullable: true,
    validators: Validators.required,
  });
  protected readonly saving = signal(false);

  constructor() {
    effect(() => this.scopesControl.reset(this.savedScopes().scopes));
  }

  protected async save() {
    this.saving.set(true);
    this.scopesControl.disable();
    try {
      const updated = await firstValueFrom(
        this.service().updateScopes(this.resourceId(), {scopes: this.scopesControl.value})
      );
      this.updated.emit(updated);
      this.scopesControl.markAsPristine();
      this.toast.success('scopes updated');
    } catch (e) {
      const message = getFormDisplayedError(e);
      if (message) {
        this.toast.error(message);
      }
    } finally {
      this.scopesControl.enable();
      this.saving.set(false);
    }
  }
}
