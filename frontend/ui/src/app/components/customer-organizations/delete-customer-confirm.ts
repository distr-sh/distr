import {CustomerOrganizationWithUsage} from '@distr-sh/distr-sdk';
import {ConfirmConfig} from '../confirm-dialog/confirm-dialog.component';

export function deleteCustomerConfirmConfig(target: CustomerOrganizationWithUsage): ConfirmConfig {
  // Left out when there are none, since most organizations have no access to service accounts.
  const serviceAccounts = target.serviceAccountCount > 0 ? `, service accounts (${target.serviceAccountCount})` : '';
  return {
    message: {
      message: 'Are you sure you want to delete this customer?',
      alert:
        target.userCount > 0 || target.serviceAccountCount > 0 || target.deploymentTargetCount > 0
          ? {
              type: 'warning',
              message: `Deleting this customer will also delete its associated users (${target.userCount})${serviceAccounts} and deployments (${target.deploymentTargetCount}) from your organization.`,
            }
          : {
              type: 'info',
              message: 'This customer has no associated users or deployments.',
            },
    },
    requiredConfirmInputText: target.name,
  };
}
