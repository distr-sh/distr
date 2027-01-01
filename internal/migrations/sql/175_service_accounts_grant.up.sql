-- Separate from the migration adding the enum value, because a newly added value cannot be used in
-- the transaction that adds it.
UPDATE Organization SET features = array_append(features, 'service_accounts')
WHERE subscription_type IN ('business', 'enterprise') AND NOT 'service_accounts' = ANY(features);
