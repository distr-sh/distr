import {inject} from '@angular/core';
import {CanActivateFn, CanMatchFn, Router, Routes} from '@angular/router';
import {CustomerOrganizationFeature, UserRole} from '@distr-sh/distr-sdk';
import {combineLatest, firstValueFrom, map} from 'rxjs';
import {getRemoteEnvironment} from '../env/remote';
import {AccessTokenDetailComponent} from './access-tokens/access-token-detail.component';
import {AccessTokensComponent} from './access-tokens/access-tokens.component';
import {AdvisoryDetailComponent} from './advisories/advisory-detail.component';
import {AdvisoryListComponent} from './advisories/advisory-list.component';
import {ApplicationDetailComponent} from './applications/application-detail.component';
import {ApplicationsPageComponent} from './applications/applications-page.component';
import {ArtifactPullsPageComponent} from './artifacts/artifact-pulls/artifact-pulls-page.component';
import {ArtifactVersionsComponent} from './artifacts/artifact-versions/artifact-versions.component';
import {ArtifactsComponent} from './artifacts/artifacts/artifacts.component';
import {CustomerOrganizationsComponent} from './components/customer-organizations/customer-organizations.component';
import {CustomerDeploymentsTabComponent} from './components/customer-organizations/detail/customer-deployments-tab.component';
import {customerDetailTabs} from './components/customer-organizations/detail/customer-detail-navigation';
import {CustomerDetailPageComponent} from './components/customer-organizations/detail/customer-detail-page.component';
import {CustomerLicensesTabComponent} from './components/customer-organizations/detail/customer-licenses-tab.component';
import {CustomerNotificationsTabComponent} from './components/customer-organizations/detail/customer-notifications-tab.component';
import {CustomerOverviewTabComponent} from './components/customer-organizations/detail/customer-overview-tab.component';
import {CustomerRegistryTabComponent} from './components/customer-organizations/detail/customer-registry-tab.component';
import {CustomerSecretsTabComponent} from './components/customer-organizations/detail/customer-secrets-tab.component';
import {CustomerServiceAccountsTabComponent} from './components/customer-organizations/detail/customer-service-accounts-tab.component';
import {CustomerSettingsTabComponent} from './components/customer-organizations/detail/customer-settings-tab.component';
import {CustomerSupportTabComponent} from './components/customer-organizations/detail/customer-support-tab.component';
import {CustomerUsersTabComponent} from './components/customer-organizations/detail/customer-users-tab.component';
import {NavShellComponent} from './components/nav-shell.component';
import {PartnerOrganizationsComponent} from './components/partner-organizations/partner-organizations.component';
import {PortalUnavailableComponent} from './components/portal-unavailable/portal-unavailable.component';
import {PartnerUsersComponent} from './components/users/partners/partner-users.component';
import {UsersPageComponent} from './components/users/users-page.component';
import {CustomerPortalBrandingComponent} from './customer-portal/branding/customer-portal-branding.component';
import {customerPortalTabs} from './customer-portal/customer-portal-navigation';
import {CustomerPortalComponent} from './customer-portal/customer-portal.component';
import {CustomerPortalDomainComponent} from './customer-portal/domain-and-sign-in/customer-portal-domain.component';
import {CustomerSettingsComponent} from './customer-settings/customer-settings.component';
import {DeploymentTargetDetailComponent} from './deployments/deployment-target-details/deployment-target-detail.component';
import {DeploymentTargetsPageComponent} from './deployments/deployment-targets-page.component';
import {CustomerHomePageComponent} from './home/customer/customer-home-page.component';
import {VendorHomePageComponent} from './home/vendor/vendor-home-page.component';
import {CustomerLicenseDetailPageComponent} from './licenses/customer-license-detail-page.component';
import {NotificationRecordsPageComponent} from './notification-records/notification-records-page.component';
import {NotificationsPageComponent} from './notifications/notifications-page.component';
import {BillingComponent} from './organization-settings/billing/billing.component';
import {OrganizationDomainsComponent} from './organization-settings/domains-and-sign-in/organization-domains.component';
import {GeneralSettingsComponent} from './organization-settings/general/general-settings.component';
import {organizationSettingsTabs} from './organization-settings/organization-settings-navigation';
import {OrganizationSettingsComponent} from './organization-settings/organization-settings.component';
import {SecretsSettingsComponent} from './organization-settings/secrets/secrets-settings.component';
import {ServiceAccountsSettingsComponent} from './organization-settings/service-accounts/service-accounts-settings.component';
import {SubscriptionCallbackComponent} from './organization-settings/subscription/subscription-callback.component';
import {SubscriptionComponent} from './organization-settings/subscription/subscription.component';
import {canOpenSubscription, subscriptionGuard} from './organization-settings/subscription/subscription.guard';
import {TeamSettingsComponent} from './organization-settings/team/team-settings.component';
import {SecretsPage} from './secrets/secrets-page.component';
import {ServiceAccountDetailComponent} from './service-accounts/service-account-detail.component';
import {ServiceAccountsPageComponent} from './service-accounts/service-accounts-page.component';
import {AuthService} from './services/auth.service';
import {ContextService} from './services/context.service';
import {FeatureFlagService} from './services/feature-flag.service';
import {OrganizationService} from './services/organization.service';
import {ToastService} from './services/toast.service';
import {SupportBundleDetailComponent} from './support-bundles/detail/support-bundle-detail.component';
import {SupportBundleListPageComponent} from './support-bundles/list/support-bundle-list-page.component';
import {SupportBundleSettingsComponent} from './support-bundles/vendor/support-bundle-settings.component';
import {BrandingTutorialComponent} from './tutorials/branding/branding-tutorial.component';
import {ControllersTutorialComponent} from './tutorials/controllers/controllers-tutorial.component';
import {RegistryTutorialComponent} from './tutorials/registry/registry-tutorial.component';
import {UsersTutorialComponent} from './tutorials/users/users-tutorial.component';
import {isSubscriptionExpired} from './types/organization';
import {UserGeneralSettingsComponent} from './user-settings/user-general-settings.component';
import {UserIdentitiesComponent} from './user-settings/user-identities.component';
import {UserSecuritySettingsComponent} from './user-settings/user-security-settings.component';
import {UserSettingsComponent} from './user-settings/user-settings.component';

function requiredRoleGuard(...userRole: UserRole[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    if (auth.isSuperAdmin() || auth.hasAnyRole(...userRole)) {
      return true;
    }
    return inject(Router).createUrlTree(['/']);
  };
}

const requireVendor: CanActivateFn = () => {
  if (inject(AuthService).isVendor()) {
    return true;
  }
  return inject(Router).createUrlTree(['/']);
};

const requireCustomer: CanActivateFn = () => {
  if (inject(AuthService).isCustomer()) {
    return true;
  }
  return inject(Router).createUrlTree(['/']);
};

const requireVendorOrPartner: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (auth.isVendor() || auth.isPartner()) {
    return true;
  }
  return inject(Router).createUrlTree(['/']);
};

const matchVendorOrPartner: CanMatchFn = () => {
  const auth = inject(AuthService);
  return auth.isVendor() || auth.isPartner();
};

const requirePartnerOrCustomer: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (auth.isPartner() || auth.isCustomer()) {
    return true;
  }
  return inject(Router).createUrlTree(['/']);
};

const requireVendorOrCustomer: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (auth.isVendor() || auth.isCustomer()) {
    return true;
  }
  return inject(Router).createUrlTree(['/']);
};

const requireNonLensContext: CanActivateFn = () => {
  if (!inject(AuthService).isLens()) {
    return true;
  }
  return inject(Router).createUrlTree(['/']);
};

function licensingEnabledGuard(): CanActivateFn {
  return async () => {
    const featureFlags = inject(FeatureFlagService);
    return await firstValueFrom(featureFlags.isLicensingEnabled$);
  };
}

function notificationsEnabledGuard(): CanActivateFn {
  return async () => {
    const featureFlags = inject(FeatureFlagService);
    return await firstValueFrom(featureFlags.isNotificationsEnabled$);
  };
}

/** Lets a customer through only when the vendor has granted any of the features. */
function requireCustomerFeature(...features: CustomerOrganizationFeature[]): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
    const context = inject(ContextService);
    const router = inject(Router);
    if (!auth.isCustomer()) {
      return true;
    }
    const customerOrganization = await firstValueFrom(context.getCustomerOrganization());
    return features.some((feature) => customerOrganization?.features.includes(feature)) || router.createUrlTree(['/']);
  };
}

function supportBundlesEnabledGuard(): CanActivateFn {
  return async () => {
    const featureFlags = inject(FeatureFlagService);
    return await firstValueFrom(featureFlags.isSupportBundlesEnabled$);
  };
}

function serviceAccountsEnabledGuard(): CanActivateFn {
  return async () => {
    const featureFlags = inject(FeatureFlagService);
    return await firstValueFrom(featureFlags.isServiceAccountsEnabled$);
  };
}

function customerSettingsEnabledGuard(): CanActivateFn {
  return async () => {
    const contextService = inject(ContextService);
    const featureFlags = inject(FeatureFlagService);
    const router = inject(Router);
    const customerOrganization = await firstValueFrom(contextService.getCustomerOrganization());
    return (
      ((await firstValueFrom(featureFlags.isCustomerSettingsEnabled$)) &&
        customerOrganization?.features?.includes('settings')) ||
      router.createUrlTree(['/'])
    );
  };
}

function partnerManagementEnabledGuard(): CanActivateFn {
  return async () => {
    const featureFlags = inject(FeatureFlagService);
    return await firstValueFrom(featureFlags.isPartnerManagementEnabled$);
  };
}

function vulnerabilitiesEnabledGuard(): CanActivateFn {
  return async () => {
    const featureFlags = inject(FeatureFlagService);
    return await firstValueFrom(featureFlags.isVulnerabilitiesEnabled$);
  };
}

function registryHostSetOrRedirectGuard(redirectTo: string): CanActivateFn {
  return async () => {
    const router = inject(Router);
    const toast = inject(ToastService);
    const env = await getRemoteEnvironment();
    if ((env.registryHost ?? '').length > 0) {
      return true;
    }
    toast.error('Registry must be enabled first!');
    return router.createUrlTree([redirectTo]);
  };
}

function portalUnavailableGuard(): CanActivateFn {
  return () => {
    const router = inject(Router);
    return combineLatest([inject(OrganizationService).get(), canOpenSubscription()]).pipe(
      map(([org, canOpen]) => (isSubscriptionExpired(org) && !canOpen) || router.createUrlTree(['/']))
    );
  };
}

const shellRoutes: Routes = [
  {
    path: '',
    canActivateChild: [subscriptionGuard],
    children: [
      {
        path: 'home',
        title: 'Home',
        component: VendorHomePageComponent,
        canMatch: [matchVendorOrPartner],
      },
      {
        path: 'home',
        title: 'Home',
        component: CustomerHomePageComponent,
        canActivate: [requireCustomer],
      },
      {
        path: 'applications',
        title: 'Applications',
        canActivate: [requireVendor],
        children: [
          {
            path: '',
            pathMatch: 'full',
            component: ApplicationsPageComponent,
          },
          {
            path: ':applicationId',
            component: ApplicationDetailComponent,
          },
        ],
      },
      {
        path: 'deployments',
        title: 'Deployments',
        children: [
          {path: '', pathMatch: 'full', component: DeploymentTargetsPageComponent},
          {path: ':deploymentTargetId', component: DeploymentTargetDetailComponent},
        ],
      },
      {
        path: 'registry',
        title: 'Registry',
        canActivate: [requireVendorOrPartner],
        children: [
          {path: '', pathMatch: 'full', component: ArtifactsComponent},
          {path: 'downloads', title: 'Downloads', component: ArtifactPullsPageComponent},
          {path: ':id', component: ArtifactVersionsComponent},
        ],
      },
      {
        path: 'artifacts',
        title: 'Artifacts',
        canActivate: [requireCustomer],
        children: [
          {path: '', pathMatch: 'full', component: ArtifactsComponent},
          {path: ':id', component: ArtifactVersionsComponent},
        ],
      },
      {
        path: 'customers',
        title: 'Customers',
        component: CustomerOrganizationsComponent,
        canActivate: [requireVendorOrPartner],
      },
      {
        path: 'customers/:customerOrganizationId',
        title: 'Customers',
        canActivate: [requireVendorOrPartner],
        children: [
          {
            path: 'service-accounts/:serviceAccountId',
            title: 'Service Accounts',
            component: ServiceAccountDetailComponent,
            canActivate: [requiredRoleGuard('admin'), customerDetailTabs.guard('service-accounts')],
          },
          {
            path: '',
            component: CustomerDetailPageComponent,
            children: [
              {
                path: 'overview',
                title: customerDetailTabs.title('overview'),
                component: CustomerOverviewTabComponent,
                canActivate: [customerDetailTabs.guard('overview')],
              },
              {
                path: 'deployments',
                title: customerDetailTabs.title('deployments'),
                component: CustomerDeploymentsTabComponent,
                canActivate: [customerDetailTabs.guard('deployments')],
              },
              {
                path: 'registry',
                title: customerDetailTabs.title('registry'),
                component: CustomerRegistryTabComponent,
                canActivate: [customerDetailTabs.guard('registry')],
              },
              {
                path: 'licenses',
                title: customerDetailTabs.title('licenses'),
                component: CustomerLicensesTabComponent,
                canActivate: [customerDetailTabs.guard('licenses')],
              },
              {
                path: 'users',
                title: customerDetailTabs.title('users'),
                component: CustomerUsersTabComponent,
                canActivate: [customerDetailTabs.guard('users')],
              },
              {
                path: 'service-accounts',
                title: customerDetailTabs.title('service-accounts'),
                component: CustomerServiceAccountsTabComponent,
                canActivate: [customerDetailTabs.guard('service-accounts')],
              },
              {
                path: 'secrets',
                title: customerDetailTabs.title('secrets'),
                component: CustomerSecretsTabComponent,
                canActivate: [customerDetailTabs.guard('secrets')],
              },
              {
                path: 'support',
                title: customerDetailTabs.title('support'),
                component: CustomerSupportTabComponent,
                canActivate: [customerDetailTabs.guard('support')],
              },
              {
                path: 'notifications',
                title: customerDetailTabs.title('notifications'),
                component: CustomerNotificationsTabComponent,
                canActivate: [customerDetailTabs.guard('notifications')],
              },
              {
                path: 'settings',
                title: customerDetailTabs.title('settings'),
                component: CustomerSettingsTabComponent,
                canActivate: [customerDetailTabs.guard('settings')],
              },
              {path: '', pathMatch: 'full', redirectTo: customerDetailTabs.firstOpenable},
            ],
          },
        ],
      },
      {
        path: 'partners',
        title: 'Partners',
        component: PartnerOrganizationsComponent,
        canActivate: [requireVendor, partnerManagementEnabledGuard()],
      },
      {
        path: 'partners/:partnerOrganizationId',
        title: 'Partners',
        canActivate: [requireVendor, partnerManagementEnabledGuard()],
        children: [
          {path: 'users', component: PartnerUsersComponent},
          {path: '', pathMatch: 'full', redirectTo: 'users'},
        ],
      },
      {
        path: 'team',
        title: 'Team',
        component: UsersPageComponent,
        canActivate: [requirePartnerOrCustomer, requiredRoleGuard('admin')],
      },
      {
        path: 'service-accounts',
        title: 'Service Accounts',
        canActivate: [
          requireCustomer,
          requiredRoleGuard('admin'),
          serviceAccountsEnabledGuard(),
          requireCustomerFeature('service_accounts'),
        ],
        children: [
          {path: '', pathMatch: 'full', component: ServiceAccountsPageComponent},
          {path: ':serviceAccountId', component: ServiceAccountDetailComponent},
        ],
      },
      {
        path: 'secrets',
        title: 'Secrets',
        component: SecretsPage,
        canActivate: [requirePartnerOrCustomer],
      },
      {
        path: 'licenses',
        title: 'Licenses',
        component: CustomerLicenseDetailPageComponent,
        canActivate: [requireCustomer, licensingEnabledGuard()],
      },
      {
        path: 'customer-portal',
        title: 'Customer Portal',
        component: CustomerPortalComponent,
        data: {userRole: 'vendor'},
        canActivate: [requireVendor, requiredRoleGuard('read_write', 'admin')],
        children: [
          {path: '', pathMatch: 'full', redirectTo: 'branding'},
          {
            path: 'branding',
            title: customerPortalTabs.title('branding'),
            component: CustomerPortalBrandingComponent,
          },
          {
            path: 'domain-and-sign-in',
            title: customerPortalTabs.title('domain-and-sign-in'),
            component: CustomerPortalDomainComponent,
            canActivate: [customerPortalTabs.guard('domain-and-sign-in')],
          },
        ],
      },
      {
        path: 'settings',
        children: [
          {
            path: '',
            pathMatch: 'full',
            redirectTo: 'organization',
          },
          {
            path: 'customer',
            title: 'Settings',
            component: CustomerSettingsComponent,
            canActivate: [requireCustomer, requiredRoleGuard('admin'), customerSettingsEnabledGuard()],
          },
          {
            path: 'organization/service-accounts/:serviceAccountId',
            title: 'Service Accounts',
            component: ServiceAccountDetailComponent,
            canActivate: [requireVendor, organizationSettingsTabs.guard('service-accounts')],
          },
          {
            path: 'organization',
            title: 'Organization Settings',
            component: OrganizationSettingsComponent,
            data: {userRole: 'vendor'},
            canActivate: [requireVendor],
            children: [
              {
                path: '',
                pathMatch: 'full',
                redirectTo: organizationSettingsTabs.firstOpenable,
              },
              {
                path: 'general',
                title: organizationSettingsTabs.title('general'),
                component: GeneralSettingsComponent,
                canActivate: [organizationSettingsTabs.guard('general')],
              },
              {
                path: 'team',
                title: organizationSettingsTabs.title('team'),
                component: TeamSettingsComponent,
                canActivate: [organizationSettingsTabs.guard('team')],
              },
              {
                path: 'service-accounts',
                title: organizationSettingsTabs.title('service-accounts'),
                component: ServiceAccountsSettingsComponent,
                canActivate: [organizationSettingsTabs.guard('service-accounts')],
              },
              {
                path: 'secrets',
                title: organizationSettingsTabs.title('secrets'),
                component: SecretsSettingsComponent,
                canActivate: [organizationSettingsTabs.guard('secrets')],
              },
              {
                path: 'domains-and-sign-in',
                title: organizationSettingsTabs.title('domains-and-sign-in'),
                component: OrganizationDomainsComponent,
                canActivate: [organizationSettingsTabs.guard('domains-and-sign-in')],
              },
              {
                path: 'subscription',
                title: organizationSettingsTabs.title('subscription'),
                canActivate: [organizationSettingsTabs.guard('subscription')],
                children: [
                  {
                    path: '',
                    pathMatch: 'full',
                    component: SubscriptionComponent,
                  },
                  {
                    path: 'callback',
                    component: SubscriptionCallbackComponent,
                  },
                ],
              },
              {
                path: 'billing',
                title: organizationSettingsTabs.title('billing'),
                component: BillingComponent,
                canActivate: [organizationSettingsTabs.guard('billing')],
              },
            ],
          },
          {
            path: 'profile',
            title: 'User Settings',
            component: UserSettingsComponent,
            children: [
              {
                path: '',
                pathMatch: 'full',
                redirectTo: 'general',
              },
              {
                path: 'general',
                component: UserGeneralSettingsComponent,
              },
              {
                path: 'security',
                component: UserSecuritySettingsComponent,
              },
              {
                path: 'identities',
                component: UserIdentitiesComponent,
              },
            ],
          },
          {
            path: 'access-tokens',
            title: 'Personal Access Tokens',
            canActivate: [requireNonLensContext],
            children: [
              {
                path: '',
                pathMatch: 'full',
                component: AccessTokensComponent,
              },
              {
                path: ':accessTokenId',
                component: AccessTokenDetailComponent,
              },
            ],
          },
        ],
      },
      {
        path: 'tutorials',
        title: 'Tutorials',
        canActivate: [requireVendor, requiredRoleGuard('admin')],
        children: [
          {
            path: '',
            pathMatch: 'full',
            redirectTo: '/home',
          },
          {
            path: 'users',
            component: UsersTutorialComponent,
          },
          {
            path: 'controllers',
            component: ControllersTutorialComponent,
          },
          {
            path: 'branding',
            component: BrandingTutorialComponent,
          },
          {
            path: 'registry',
            canActivate: [registryHostSetOrRedirectGuard('/home')],
            component: RegistryTutorialComponent,
          },
        ],
      },
      {
        path: 'notifications',
        title: 'Notifications',
        canActivate: [
          requireVendorOrCustomer,
          notificationsEnabledGuard(),
          requireCustomerFeature('alerts', 'update_notifications'),
        ],
        children: [
          {path: '', pathMatch: 'full', component: NotificationsPageComponent},
          {path: 'history', title: 'Notification History', component: NotificationRecordsPageComponent},
        ],
      },
      {
        path: 'support',
        title: 'Support',
        canActivate: [supportBundlesEnabledGuard(), requireCustomerFeature('support_bundles')],
        children: [
          {
            path: '',
            pathMatch: 'full',
            component: SupportBundleListPageComponent,
          },
          {
            path: 'settings',
            title: 'Support Bundle Settings',
            component: SupportBundleSettingsComponent,
            canActivate: [requireVendor, requiredRoleGuard('read_write', 'admin')],
          },
          {
            path: ':supportBundleId',
            component: SupportBundleDetailComponent,
          },
        ],
      },
      {
        path: 'security',
        title: 'Security',
        canActivate: [vulnerabilitiesEnabledGuard(), requireCustomerFeature('vulnerabilities')],
        children: [
          {
            path: '',
            pathMatch: 'full',
            component: AdvisoryListComponent,
          },
          {
            path: ':advisoryId',
            component: AdvisoryDetailComponent,
          },
        ],
      },
    ],
  },
  {
    path: 'unavailable',
    title: 'Portal Unavailable',
    canActivate: [portalUnavailableGuard()],
    component: PortalUnavailableComponent,
  },
];

export const routes: Routes = [{path: '', component: NavShellComponent, children: shellRoutes}];
