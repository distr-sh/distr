[**@distr-sh/distr-sdk**](../README.md)

---

[@distr-sh/distr-sdk](../README.md) / UpdateDeploymentTargetRequest

# Interface: UpdateDeploymentTargetRequest

## Extends

- [`DeploymentTargetSettings`](DeploymentTargetSettings.md)

## Properties

### automaticUpdatesEnabled?

> `optional` **automaticUpdatesEnabled?**: `boolean`

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`automaticUpdatesEnabled`](DeploymentTargetSettings.md#automaticupdatesenabled)

---

### controllerVersionId?

> `optional` **controllerVersionId?**: `string`

---

### deploymentLogsAfter?

> `optional` **deploymentLogsAfter?**: `string`

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`deploymentLogsAfter`](DeploymentTargetSettings.md#deploymentlogsafter)

---

### deploymentLogsEnabled

> **deploymentLogsEnabled**: `boolean`

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`deploymentLogsEnabled`](DeploymentTargetSettings.md#deploymentlogsenabled)

---

### dockerEndpoint?

> `optional` **dockerEndpoint?**: `string`

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`dockerEndpoint`](DeploymentTargetSettings.md#dockerendpoint)

---

### imageCleanupEnabled

> **imageCleanupEnabled**: `boolean`

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`imageCleanupEnabled`](DeploymentTargetSettings.md#imagecleanupenabled)

---

### issuesIgnored?

> `optional` **issuesIgnored?**: `boolean`

Keeps the current value when absent. Customers cannot set it.

---

### metricsEnabled

> **metricsEnabled**: `boolean`

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`metricsEnabled`](DeploymentTargetSettings.md#metricsenabled)

---

### name

> **name**: `string`

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`name`](DeploymentTargetSettings.md#name)

---

### nodeSelector?

> `optional` **nodeSelector?**: `Record`\<`string`, `string`\>

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`nodeSelector`](DeploymentTargetSettings.md#nodeselector)

---

### podAnnotations?

> `optional` **podAnnotations?**: `Record`\<`string`, `string`\>

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`podAnnotations`](DeploymentTargetSettings.md#podannotations)

---

### resources?

> `optional` **resources?**: [`DeploymentTargetResources`](DeploymentTargetResources.md)

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`resources`](DeploymentTargetSettings.md#resources)

---

### tolerations?

> `optional` **tolerations?**: [`DeploymentTargetToleration`](DeploymentTargetToleration.md)[]

#### Inherited from

[`DeploymentTargetSettings`](DeploymentTargetSettings.md).[`tolerations`](DeploymentTargetSettings.md#tolerations)
