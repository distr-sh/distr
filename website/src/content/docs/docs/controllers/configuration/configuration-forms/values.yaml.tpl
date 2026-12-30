replicaCount: {{ .Form.replicas }}
licenseKey: {{ .Form.licenseKey }}

{{- if eq .Form.cloudProvider "aws" }}
aws:
  region: {{ quote .Form.aws.region }}
postgresql:
  enabled: {{ not .Form.aws.externalDatabase }}
{{- if .Form.aws.externalDatabase }}
externalDatabase:
  url: {{ .Form.aws.database.url }}
{{- end }}
{{- end }}

{{- if eq .Form.cloudProvider "gcp" }}
gcp:
  projectId: {{ quote .Form.gcp.projectId }}
{{- end }}
