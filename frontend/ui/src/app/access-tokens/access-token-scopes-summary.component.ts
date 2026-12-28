import {Component, computed, input} from '@angular/core';
import {UserRole} from '@distr-sh/distr-sdk';
import {OrganizationKind} from '../../util/organization-kind';
import {UserRoleLabelPipe} from '../../util/user-role';
import {AccessToken} from '../types/access-token';
import {
  accessTokenRole,
  accessTokenScopeOptions,
  effectiveAccessTokenScopes,
  hasFullAccess,
} from './access-token-scopes';

@Component({
  selector: 'app-access-token-scopes-summary',
  imports: [UserRoleLabelPipe],
  template: `
    @if (fullAccess()) {
      Full access
      @if (fixedRole(); as fixedRole) {
        ({{ fixedRole | userRoleLabel }})
      }
    } @else if (scopes().length > 2) {
      {{ scopes().length }} scopes
    } @else {
      {{ allScopes() || 'No access' }}
    }
  `,
  host: {class: 'block', '[title]': 'allScopes()'},
})
export class AccessTokenScopesSummaryComponent {
  public readonly token = input.required<AccessToken>();
  /** The kind of organization the token acts in. */
  public readonly organizationKind = input.required<OrganizationKind>();
  /** The role of the token's owner. */
  public readonly role = input.required<UserRole | undefined>();

  private readonly effectiveRole = computed(() => accessTokenRole(this.token().userRole, this.role()));
  private readonly options = computed(() => accessTokenScopeOptions(this.organizationKind(), this.effectiveRole()));

  protected readonly scopes = computed(() => effectiveAccessTokenScopes(this.options(), this.token().scopes));
  protected readonly allScopes = computed(() => this.scopes().join(', '));
  protected readonly fullAccess = computed(() => hasFullAccess(this.options(), this.scopes()));
  // The role of a token created while a role could still be picked for it, capped at its owner's.
  protected readonly fixedRole = computed(() => (this.token().userRole ? this.effectiveRole() : undefined));
}
