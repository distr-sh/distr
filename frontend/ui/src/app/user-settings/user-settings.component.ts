import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ActivatedRoute, NavigationEnd, Router, RouterOutlet} from '@angular/router';
import {filter} from 'rxjs';
import {AlertComponent} from '../components/alert/alert.component';
import {PageComponent} from '../components/page.component';
import {TabBarComponent, TabItem} from '../components/tab-bar.component';
import {I18nService} from '../i18n/i18n.service';
import {AuthService} from '../services/auth.service';

const userSettingsTabs = ['general', 'security', 'identities'] as const;
const defaultTab: UserSettingsTab = 'general';

type UserSettingsTab = (typeof userSettingsTabs)[number];

@Component({
  templateUrl: './user-settings.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [AlertComponent, TabBarComponent, RouterOutlet, PageComponent],
})
export class UserSettingsComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);

  // A session cannot become one, or stop being one, without a new login, so this is read once.
  protected readonly customOidcSession = this.auth.isCustomOidcSession();

  protected readonly labels = this.i18n.labels({
    oidcInfo:
      "You signed in through your organization's identity provider, so you cannot change your e-mail address, set up multi-factor authentication or disconnect an identity here. Request a password reset on the Security tab to sign in with a password instead, which also lets you set your first one.",
  });

  protected readonly tabs = computed<TabItem<UserSettingsTab>[]>(() => [
    {id: 'general', label: this.i18n.translate('General')},
    {id: 'security', label: this.i18n.translate('Security')},
    {id: 'identities', label: this.i18n.translate('Connected identities')},
  ]);

  protected readonly activeTab = signal(this.tabFromRoute());

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => this.activeTab.set(this.tabFromRoute()));
  }

  protected onTabClick(tab: TabItem<UserSettingsTab>) {
    this.router.navigate([tab.id], {relativeTo: this.route});
  }

  private tabFromRoute(): UserSettingsTab {
    const path = this.route.snapshot.firstChild?.routeConfig?.path;
    return userSettingsTabs.find((tab) => tab === path) ?? defaultTab;
  }
}
