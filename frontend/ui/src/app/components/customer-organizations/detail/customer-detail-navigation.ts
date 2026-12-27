import {defineRoutedTabs} from '../../../navigation/tabs';
import {customerFeaturesLock} from '../../../types/customer-features';
import {FeatureLock, isLocked} from '../../../types/feature-lock';

export type CustomerDetailTabId =
  | 'overview'
  | 'users'
  | 'service-accounts'
  | 'deployments'
  | 'registry'
  | 'secrets'
  | 'licenses'
  | 'notifications'
  | 'support'
  | 'settings';

const serviceAccountsLock = customerFeaturesLock('service_accounts');
const licensesLock: FeatureLock = {requiresAnyOf: ['licensing']};
const notificationsLock = customerFeaturesLock('alerts', 'update_notifications');
const supportLock = customerFeaturesLock('support_bundles');

export const customerDetailTabs = defineRoutedTabs<CustomerDetailTabId>('Customers', [
  {id: 'overview', label: 'Overview'},
  {id: 'users', label: 'Users'},
  {
    id: 'service-accounts',
    label: 'Service Accounts',
    visible: (c) => !c.user.isPartner || !isLocked(serviceAccountsLock, c.features),
    locked: serviceAccountsLock,
  },
  {id: 'deployments', label: 'Deployments'},
  {id: 'registry', label: 'Registry'},
  {id: 'secrets', label: 'Secrets'},
  {
    id: 'licenses',
    label: 'Licenses',
    visible: (c) => !c.user.isPartner || !isLocked(licensesLock, c.features),
    locked: licensesLock,
  },
  {
    id: 'notifications',
    label: 'Notifications',
    visible: (c) => !c.user.isPartner || !isLocked(notificationsLock, c.features),
    locked: notificationsLock,
  },
  {
    id: 'support',
    label: 'Support',
    visible: (c) => !c.user.isPartner || !isLocked(supportLock, c.features),
    locked: supportLock,
  },
  {id: 'settings', label: 'Settings'},
]);
