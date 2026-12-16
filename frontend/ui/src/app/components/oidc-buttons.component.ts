import {ChangeDetectionStrategy, Component, computed, inject, input} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faGithub, faGoogle, faMicrosoft} from '@fortawesome/free-brands-svg-icons';
import {faArrowRightToBracket} from '@fortawesome/free-solid-svg-icons';
import {LastLoginMethodService} from '../services/last-login-method.service';
import {PortalService} from '../services/portal.service';

@Component({
  selector: 'app-oidc-buttons',
  imports: [FaIconComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './oidc-buttons.component.html',
})
export class OidcButtonsComponent {
  protected readonly loginConfig = inject(PortalService).loginConfig;
  protected readonly lastLoginMethod = inject(LastLoginMethodService);

  readonly label = input('Or use one of these to sign in:');
  readonly flow = input<'login' | 'registration'>('login');

  protected readonly lastUsed = computed(() => (this.flow() === 'login' ? this.lastLoginMethod.method() : undefined));

  protected getLoginURL(provider: string): string {
    const url = `/api/v1/auth/oidc/${provider}`;
    return this.flow() === 'registration' ? `${url}?flow=registration` : url;
  }

  protected readonly faGithub = faGithub;
  protected readonly faGoogle = faGoogle;
  protected readonly faMicrosoft = faMicrosoft;
  protected readonly faArrowRightToBracket = faArrowRightToBracket;
}
