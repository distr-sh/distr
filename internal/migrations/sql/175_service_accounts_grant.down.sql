UPDATE CustomerOrganization SET features = array_remove(features, 'service_accounts')
WHERE 'service_accounts' = ANY(features);

UPDATE Organization SET features = array_remove(features, 'service_accounts')
WHERE 'service_accounts' = ANY(features);
