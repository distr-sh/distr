import {
  Advisory,
  AdvisoryStatus,
  Application,
  ApplicationVersion,
  CustomerOrganization,
  CustomerOrganizationFeature,
  CustomerOrganizationWithUsage,
  DeploymentRevisionStatus,
  DeploymentStatusType,
  DeploymentTarget,
  DeploymentWithLatestRevision,
} from '@distr-sh/distr-sdk';
import dayjs from 'dayjs';
import {LatestArtifactPull} from '../../types/artifact-version-pull';
import {License} from '../../types/license';
import {SupportBundle} from '../../types/support-bundle';
import {
  toAffectedCustomerNames,
  toCustomerUpdates,
  toDeploymentHealth,
  toVendorHomeAdvisorySummary,
  toVendorHomeCustomers,
  toVendorHomeLicenses,
  toVendorHomeUpdates,
} from './vendor-home-mappers';

const fresh = () => dayjs().toISOString();
const old = () => dayjs().subtract(1, 'hour').toISOString();

const status = (type: DeploymentStatusType, createdAt = fresh()): DeploymentRevisionStatus => ({
  createdAt,
  deploymentRevisionId: 'revision',
  type,
  message: '',
});

const deployment = (
  latestStatus?: DeploymentRevisionStatus,
  currentStatus?: DeploymentRevisionStatus
): DeploymentWithLatestRevision => ({
  deploymentTargetId: 'target',
  application: {name: 'app', type: 'docker'},
  applicationId: 'app',
  applicationName: 'app',
  applicationVersionId: 'version',
  applicationVersionName: '1.0.0',
  applicationLink: '',
  latestStatus,
  currentStatus,
});

const customer = (id: string): CustomerOrganization => ({
  id,
  createdAt: fresh(),
  name: id,
  features: [],
});

const target = (
  deployments: DeploymentWithLatestRevision[],
  customerOrganization?: CustomerOrganization
): DeploymentTarget => ({
  name: 'target',
  type: 'docker',
  customerOrganization,
  deployments,
  metricsEnabled: false,
  imageCleanupEnabled: false,
  deploymentLogsEnabled: false,
});

describe('toDeploymentHealth', () => {
  it('should count a stale deployment as stale only and leave out unknown ones', () => {
    const targets = [
      target([deployment(status('healthy')), deployment(status('running')), deployment(status('error'))]),
      target([
        deployment(status('healthy', old())),
        deployment(status('progressing')),
        deployment(),
        deployment(status('healthy')),
      ]),
    ];
    expect(toDeploymentHealth(targets)).toEqual({
      total: 7,
      healthy: 2,
      running: 1,
      error: 1,
      stale: 1,
      progressing: 1,
      ignored: 0,
    });
  });

  it('should count the errors and stale deployments of a target with ignored issues as ignored only', () => {
    const deployments = [
      deployment(status('error')),
      deployment(status('healthy', old())),
      deployment(status('healthy')),
    ];
    expect(toDeploymentHealth([{...target(deployments), issuesIgnored: true}])).toEqual({
      total: 3,
      healthy: 1,
      running: 0,
      error: 0,
      stale: 0,
      progressing: 0,
      ignored: 2,
    });
  });

  it('should judge a deployment by its applied revision, not by a failed update', () => {
    const failedUpdate = deployment(status('error'), status('healthy'));
    expect(toDeploymentHealth([target([failedUpdate])])).toEqual({
      total: 1,
      healthy: 1,
      running: 0,
      error: 0,
      stale: 0,
      progressing: 0,
      ignored: 0,
    });
  });
});

describe('toAffectedCustomerNames', () => {
  it('should name each customer once and fall back to the name of a target without a customer', () => {
    const slack = customer('Slack');
    const targets = [
      target([deployment(status('error'))], slack),
      target([deployment(status('healthy')), deployment(status('error'))], slack),
      target([deployment(status('healthy', old()))], customer('Zoom')),
      target([deployment(status('healthy'))], customer('Figma')),
      {...target([deployment(status('error'))]), id: 'own', name: 'Staging'},
      {...target([deployment(status('error'))], customer('Ignored')), issuesIgnored: true},
    ];
    expect(toAffectedCustomerNames(targets, 'error')).toEqual(['Slack', 'Staging']);
    expect(toAffectedCustomerNames(targets, 'stale')).toEqual(['Zoom']);
  });
});

const version = (id: string, createdAt: string): ApplicationVersion => ({id, name: id, createdAt});

const application: Application = {
  id: 'app',
  name: 'app',
  type: 'docker',
  versioningStrategy: 'semver',
  versions: [version('1.0.0', '2026-01-01T00:00:00Z'), version('2.0.0', '2026-02-01T00:00:00Z')],
};

const deploymentOf = (versionId: string): DeploymentWithLatestRevision => ({
  ...deployment(status('healthy')),
  application,
  applicationVersionId: versionId,
});

const pull = (customerOrganizationId: string, availableUpdate?: string): LatestArtifactPull => ({
  customerOrganizationId,
  artifactId: 'artifact',
  artifactName: 'artifact',
  versionName: '1.0.0',
  availableUpdate,
});

describe('toCustomerUpdates', () => {
  it('should name the versions only when every update is between the same two of one application or artifact', () => {
    const acme = customer('acme');
    const otherApplication: Application = {
      ...application,
      id: 'other',
      versions: [
        {...version('other-1', '2026-01-01T00:00:00Z'), name: '1.0.0'},
        {...version('other-2', '2026-02-01T00:00:00Z'), name: '2.0.0'},
      ],
    };
    const otherDeployment = {...deploymentOf('other-1'), application: otherApplication};
    const versionUpdate = (deployments: DeploymentWithLatestRevision[], pulls: LatestArtifactPull[] = []) =>
      toCustomerUpdates(acme, [target(deployments, acme)], [application, otherApplication], [], pulls).versionUpdate;

    expect(versionUpdate([deploymentOf('1.0.0'), deploymentOf('1.0.0'), deploymentOf('2.0.0')])).toEqual({
      from: '1.0.0',
      to: '2.0.0',
    });
    expect(versionUpdate([deploymentOf('1.0.0'), otherDeployment])).toBeUndefined();
    expect(
      versionUpdate([deploymentOf('1.0.0'), {...deploymentOf('0.9.0'), applicationVersionName: '0.9.0'}])
    ).toBeUndefined();
    expect(versionUpdate([deploymentOf('2.0.0')], [pull('acme', '3.0.0')])).toBeUndefined();
    expect(versionUpdate([], [pull('acme', '3.0.0'), pull('acme')])).toEqual({from: '1.0.0', to: '3.0.0'});
    expect(versionUpdate([], [pull('acme', '3.0.0'), {...pull('acme', '3.0.0'), artifactId: 'b'}])).toBeUndefined();
  });

  it('should count the deployments and fall back to the artifact pulls without any', () => {
    const acme = customer('acme');
    const pulls = [pull('acme', '2.0.0'), pull('acme'), pull('acme', '3.0.0'), pull('other', '2.0.0')];
    const counts = (deployments: DeploymentWithLatestRevision[]) =>
      toCustomerUpdates(acme, [target(deployments, acme)], [application], [], pulls);
    expect(counts([deploymentOf('1.0.0'), deploymentOf('2.0.0')])).toMatchObject({outdated: 1, total: 2});
    expect(counts([])).toMatchObject({outdated: 2, total: 3});
  });

  it('should never count a deployment with ignored issues as outdated nor fall back to the artifact pulls', () => {
    const acme = customer('acme');
    const ignored = {...target([deploymentOf('1.0.0')], acme), issuesIgnored: true};
    const pulls = [pull('acme', '2.0.0')];
    expect(toCustomerUpdates(acme, [ignored], [application], [], pulls)).toMatchObject({outdated: 0, total: 1});
    expect(
      toCustomerUpdates(acme, [ignored, target([deploymentOf('1.0.0')], acme)], [application], [], pulls)
    ).toMatchObject({outdated: 1, total: 2, outdatedDeployments: 1});
  });

  it('should start from the version that runs while a newer revision has not been applied', () => {
    const acme = customer('acme');
    const pending: DeploymentWithLatestRevision = {
      ...deploymentOf('2.0.0'),
      applicationVersionName: '2.0.0',
      currentApplicationVersionId: '1.0.0',
      currentApplicationVersionName: '1.0.0',
    };
    expect(toCustomerUpdates(acme, [target([pending], acme)], [application], [], []).versionUpdate).toEqual({
      from: '1.0.0',
      to: '2.0.0',
    });
  });
});

describe('toVendorHomeUpdates', () => {
  it('should judge a customer by its deployments and fall back to its artifact pulls without any', () => {
    const [current, outdated, pulledOutdated, pulledCurrent, idle] = ['a', 'b', 'c', 'd', 'e'].map(customer);
    const targets = [
      target([deploymentOf('2.0.0')], current),
      target([], current),
      target([deploymentOf('1.0.0'), deploymentOf('2.0.0')], outdated),
      target([deploymentOf('1.0.0')], outdated),
      target([], pulledOutdated),
      target([deploymentOf('1.0.0')]),
    ];
    const pulls = [pull('a', '2.0.0'), pull('c', '2.0.0'), pull('d')];
    expect(
      toVendorHomeUpdates([current, outdated, pulledOutdated, pulledCurrent, idle], targets, [application], [], pulls)
    ).toEqual({totalCustomers: 5, hasDeploymentsOrPulls: true, outdatedCustomers: 2});
  });
});

describe('toVendorHomeAdvisorySummary', () => {
  it('should report affected customers for open advisories only', () => {
    const advisory = (status: AdvisoryStatus, affected: boolean) => ({status, affected}) as Advisory;
    const closed = [advisory('resolved', true), advisory('canceled', true)];
    expect(toVendorHomeAdvisorySummary([...closed, advisory('published', false)]).anyCustomerAffected).toBe(false);
    expect(toVendorHomeAdvisorySummary([...closed, advisory('published', true)]).anyCustomerAffected).toBe(true);
  });
});

describe('toVendorHomeLicenses', () => {
  it('should leave out valid licenses and count missing ones only once some customer has a license', () => {
    const now = dayjs('2026-06-01T00:00:00Z');
    const license = (id: string, expiresInDays: number): License => ({
      customerOrganization: customer(id),
      licenseKeys: [{id: 'key', name: 'key', expiresAt: now.add(expiresInDays, 'day').toISOString()}],
      applicationEntitlements: [],
      artifactEntitlements: [],
    });
    const licenses = [
      license('expired_customer', -1),
      license('expiring_customer', 10),
      license('valid_customer', 100),
    ];
    const customers = [...licenses.map((it) => it.customerOrganization), customer('unlicensed_customer')];
    expect(toVendorHomeLicenses(customers, licenses, now)).toEqual({
      isLicensingInUse: true,
      issueByCustomer: new Map([
        ['expired_customer', 'expired'],
        ['expiring_customer', 'expiring'],
        ['unlicensed_customer', 'no_license'],
      ]),
    });
    expect(
      toVendorHomeLicenses([customer('unlicensed_customer'), customer('other_unlicensed_customer')], [], now)
    ).toEqual({
      isLicensingInUse: false,
      issueByCustomer: new Map(),
    });
  });
});

describe('toVendorHomeCustomers', () => {
  const customerWithUsage = (
    id: string,
    features: CustomerOrganizationFeature[] = ['deployment_targets', 'artifacts'],
    userCount = 0
  ): CustomerOrganizationWithUsage => ({...customer(id), features, userCount, deploymentTargetCount: 0});

  it('should collect the issues of each customer and order customers by their count, then by name', () => {
    const [zeta, alpha, errors, pulled, licensed, support] = [
      'zeta',
      'alpha',
      'errors',
      'pulled',
      'licensed',
      'support',
    ].map((id) => customerWithUsage(id));
    const targets = [
      target([deploymentOf('2.0.0')], zeta),
      target([{...deploymentOf('1.0.0'), latestStatus: status('error')}, deployment(status('healthy', old()))], errors),
      target([deployment(status('error'))]),
      target([], pulled),
    ];
    const bundle = (customerOrganizationId: string) => ({customerOrganizationId}) as SupportBundle;
    const result = toVendorHomeCustomers(
      [zeta, alpha, errors, pulled, licensed, support],
      targets,
      [application],
      [],
      [pull('pulled', '2.0.0'), pull('zeta', '2.0.0')],
      {
        isLicensingInUse: true,
        issueByCustomer: new Map([
          ['licensed', 'expired'],
          ['support', 'expiring'],
        ]),
      },
      [bundle('support'), bundle('support'), bundle('other')]
    );
    expect(result.map((c) => [c.id, c.issues])).toEqual([
      [
        'errors',
        [
          {type: 'error', count: 1},
          {type: 'stale', count: 1},
          {type: 'outdated', count: 1},
        ],
      ],
      [
        'support',
        [
          {type: 'expiring', count: 1},
          {type: 'support', count: 2},
        ],
      ],
      ['licensed', [{type: 'expired', count: 1}]],
      ['pulled', [{type: 'outdated', count: 1}]],
      ['alpha', []],
      ['zeta', []],
    ]);
  });

  it('should show the usage of the first feature the customer has, counting each downloaded artifact once', () => {
    const customers = [
      customerWithUsage('deployments', ['deployment_targets', 'artifacts']),
      customerWithUsage('downloads', ['artifacts']),
      customerWithUsage('users', [], 3),
    ];
    const targets = [target([deploymentOf('2.0.0'), deploymentOf('2.0.0')], customers[0])];
    const pulls = [pull('deployments'), pull('downloads'), pull('downloads'), {...pull('downloads'), artifactId: 'b'}];
    expect(toVendorHomeCustomers(customers, targets, [application], [], pulls, null, null)).toEqual([
      expect.objectContaining({id: 'deployments', usage: {type: 'deployments', count: 2}}),
      expect.objectContaining({id: 'downloads', usage: {type: 'downloads', count: 2}}),
      expect.objectContaining({id: 'users', usage: {type: 'users', count: 3}}),
    ]);
  });
});
