import {ServiceAccount} from '../types/service-account';

export function deleteServiceAccountConfirm(serviceAccount: ServiceAccount): string {
  return (
    `Really delete the service account '${serviceAccount.name}'? ` +
    'Everything that still authenticates with its tokens stops working.'
  );
}
