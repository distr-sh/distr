import {afterRenderEffect, Component, computed, ElementRef, inject, input, signal, viewChild} from '@angular/core';
import {FaIconComponent, IconDefinition} from '@fortawesome/angular-fontawesome';
import {faGithub, faGoogle, faMicrosoft} from '@fortawesome/free-brands-svg-icons';
import {faArrowRightToBracket} from '@fortawesome/free-solid-svg-icons';
import {I18nService} from '../i18n/i18n.service';
import {LastLoginMethodService} from '../services/last-login-method.service';
import {PortalService} from '../services/portal.service';

interface OidcButton {
  method: string;
  href: string;
  label: string;
  icon: IconDefinition;
}

@Component({
  selector: 'app-oidc-buttons',
  imports: [FaIconComponent],
  templateUrl: './oidc-buttons.component.html',
})
export class OidcButtonsComponent {
  private readonly loginConfig = inject(PortalService).loginConfig;
  protected readonly lastLoginMethod = inject(LastLoginMethodService);
  private readonly storedLastLoginMethod = this.lastLoginMethod.get();
  private readonly i18n = inject(I18nService);

  protected readonly labels = this.i18n.labels({
    genericProvider: 'Generic OIDC Provider',
    lastUsed: 'Last used',
  });

  readonly label = input('Or use one of these to sign in:');
  readonly flow = input<'login' | 'registration'>('login');

  protected readonly lastUsed = computed(() => (this.flow() === 'login' ? this.storedLastLoginMethod : undefined));

  protected readonly buttons = computed<OidcButton[]>(() => {
    const config = this.loginConfig();
    const builtIn = [
      {method: 'github', enabled: config.oidcGithubEnabled, label: 'GitHub', icon: faGithub},
      {method: 'google', enabled: config.oidcGoogleEnabled, label: 'Google', icon: faGoogle},
      {method: 'microsoft', enabled: config.oidcMicrosoftEnabled, label: 'Microsoft', icon: faMicrosoft},
      {
        method: 'generic',
        enabled: config.oidcGenericEnabled,
        label: this.labels().genericProvider,
        icon: faArrowRightToBracket,
      },
    ];
    return [
      ...builtIn
        .filter((button) => button.enabled)
        .map(({method, label, icon}) => ({method, label, icon, href: this.getLoginURL(method)})),
      ...config.oidcProviders.map((provider) => ({
        method: provider.loginPath,
        href: provider.loginPath,
        label: provider.name,
        icon: faArrowRightToBracket,
      })),
    ];
  });

  protected readonly stacked = signal(false);
  private readonly container = viewChild<ElementRef<HTMLElement>>('container');

  constructor() {
    // Measured in the row layout, where the buttons have their natural width.
    afterRenderEffect(() => {
      this.buttons();
      const container = this.container()?.nativeElement;
      if (container) {
        const buttons = Array.from(container.children) as HTMLElement[];
        const gap = parseFloat(getComputedStyle(container).columnGap) || 0;
        const rowWidth = buttons.reduce((sum, button) => sum + button.offsetWidth, gap * (buttons.length - 1));
        this.stacked.set(rowWidth > container.clientWidth);
      }
    });
  }

  private getLoginURL(provider: string): string {
    const url = `/api/v1/auth/oidc/${provider}`;
    return this.flow() === 'registration' ? `${url}?flow=registration` : url;
  }
}
