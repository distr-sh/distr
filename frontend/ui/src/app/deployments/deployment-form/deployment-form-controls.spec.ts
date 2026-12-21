import {DeploymentFormConfiguration, DeploymentFormField} from '../../types/deployment-form';
import {
  applyDeploymentFormVisibility,
  buildDeploymentFormControls,
  deploymentFormAnswers,
} from './deployment-form-controls';

function field(name: string, type: DeploymentFormField['type'], defaultValue?: string | boolean): DeploymentFormField {
  return {name, type, defaultValue, immutable: false, constraints: {required: false}};
}

const configuration: DeploymentFormConfiguration = {
  fields: [field('cloudProvider', 'options', 'aws')],
  groups: [
    {
      id: 'aws',
      showIf: {field: 'cloudProvider', in: ['aws']},
      fields: [field('region', 'text', 'eu-central-1'), field('privateLink', 'boolean')],
      groups: [
        {
          id: 'endpoint',
          showIf: {field: 'aws.privateLink', in: [true]},
          fields: [field('serviceName', 'text')],
          groups: [],
        },
      ],
    },
    {
      id: 'gcp',
      showIf: {field: 'cloudProvider', in: ['gcp']},
      fields: [field('project', 'text')],
      groups: [],
    },
    {
      id: 'privateLinkHint',
      showIf: {field: 'aws.privateLink', in: [true]},
      fields: [field('note', 'text')],
      groups: [],
    },
  ],
};

describe('deployment form controls', () => {
  it('answers only the visible groups and leaves locked fields to the server', () => {
    const controls = buildDeploymentFormControls(configuration.fields, configuration.groups, {
      cloudProvider: 'aws',
      aws: {region: 'us-east-1', privateLink: true, endpoint: {serviceName: 'svc'}},
    });
    applyDeploymentFormVisibility(configuration, controls, new Set(['aws.region']));

    expect(deploymentFormAnswers(controls)).toEqual({
      cloudProvider: 'aws',
      aws: {privateLink: true, endpoint: {serviceName: 'svc'}},
      privateLinkHint: {note: ''},
    });
  });

  it('hides a group whose condition reads a field of a hidden group', () => {
    const controls = buildDeploymentFormControls(configuration.fields, configuration.groups, {
      cloudProvider: 'aws',
      aws: {privateLink: true},
    });
    applyDeploymentFormVisibility(configuration, controls, new Set());
    controls.get('cloudProvider')?.setValue('gcp');

    expect(applyDeploymentFormVisibility(configuration, controls, new Set())).toBe(true);
    expect(deploymentFormAnswers(controls)).toEqual({cloudProvider: 'gcp', gcp: {project: ''}});
  });
});
