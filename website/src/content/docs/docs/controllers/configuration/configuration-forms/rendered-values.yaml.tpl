replicaCount: 2
licenseKey: {{ .LicenseKeys.production }}
aws:
  region: "eu-central-1"
postgresql:
  enabled: false
externalDatabase:
  url: {{ .Secrets.POSTGRES_URL }}
