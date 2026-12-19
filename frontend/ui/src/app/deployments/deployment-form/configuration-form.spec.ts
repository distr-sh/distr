import {DeploymentForm, DeploymentFormField} from '../../types/deployment-form';
import {
  applyConfigurationFormVisibility,
  buildConfigurationFormGroup,
  configurationFormAnswers,
} from './configuration-form';

function field(name: string, type: DeploymentFormField['type'], defaultValue?: string | boolean): DeploymentFormField {
  return {name, type, defaultValue, immutable: false, constraints: {required: false}};
}

const form: DeploymentForm = {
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

describe('configuration form', () => {
  it('answers only the visible groups and leaves locked fields to the server', () => {
    const group = buildConfigurationFormGroup(form.fields, form.groups, {
      cloudProvider: 'aws',
      aws: {region: 'us-east-1', privateLink: true, endpoint: {serviceName: 'svc'}},
    });
    applyConfigurationFormVisibility(form, group, new Set(['aws.region']));

    expect(configurationFormAnswers(group)).toEqual({
      cloudProvider: 'aws',
      aws: {privateLink: true, endpoint: {serviceName: 'svc'}},
      privateLinkHint: {note: ''},
    });
  });

  it('hides a group whose condition reads a field of a hidden group', () => {
    const group = buildConfigurationFormGroup(form.fields, form.groups, {
      cloudProvider: 'aws',
      aws: {privateLink: true},
    });
    applyConfigurationFormVisibility(form, group, new Set());
    group.get('cloudProvider')?.setValue('gcp');

    expect(applyConfigurationFormVisibility(form, group, new Set())).toBe(true);
    expect(configurationFormAnswers(group)).toEqual({cloudProvider: 'gcp', gcp: {project: ''}});
  });
});
