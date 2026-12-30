import {DeploymentRequest, DeploymentRevisionResponse, DeploymentWithLatestRevision} from '@distr-sh/distr-sdk';

export type DeploymentConfigurationMode = 'manual' | 'form';

export type DeploymentFormFieldType = 'text' | 'number' | 'boolean' | 'options' | 'secret' | 'licenseKey';

export type DeploymentFormAnswer = string | number | boolean | null;

/** A secret field holds the key of the secret and a license key field the name of the license key, never their values. */
export interface DeploymentFormState {
  [name: string]: DeploymentFormAnswer | DeploymentFormState;
}

export interface DeploymentFormConfiguration {
  fields: DeploymentFormField[];
  groups: DeploymentFormGroup[];
}

export interface DeploymentFormField {
  name: string;
  type: DeploymentFormFieldType;
  label?: string;
  description?: string;
  defaultValue?: DeploymentFormAnswer;
  immutable: boolean;
  options?: DeploymentFormOption[];
  constraints: DeploymentFormConstraints;
}

export interface DeploymentFormOption {
  value: string;
  label?: string;
}

export interface DeploymentFormConstraints {
  required: boolean;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

export interface DeploymentFormGroup {
  id: string;
  label?: string;
  description?: string;
  showIf?: DeploymentFormCondition;
  fields: DeploymentFormField[];
  groups: DeploymentFormGroup[];
}

export interface DeploymentFormCondition {
  field: string;
  in: DeploymentFormAnswer[];
}

export interface DeploymentFormRenderRequest {
  applicationVersionId: string;
  deploymentTargetId?: string;
  customerOrganizationId?: string;
  deploymentId?: string;
  formState?: DeploymentFormState;
}

export interface DeploymentForm {
  formState: DeploymentFormState;
  lockedFields: string[];
  errors: DeploymentFormFieldError[];
  renderError?: string;
  valuesYaml?: string;
  envFileData?: string;
  secretKeys: string[];
  licenseKeyNames: string[];
}

export interface DeploymentFormFieldError {
  path: string;
  message: string;
}

interface WithDeploymentForm {
  configurationMode?: DeploymentConfigurationMode;
  formState?: DeploymentFormState;
}

export type DeploymentRequestWithForm = DeploymentRequest & WithDeploymentForm;

export type DeploymentWithForm = DeploymentWithLatestRevision & WithDeploymentForm;

export type DeploymentRevisionWithForm = DeploymentRevisionResponse & {
  configurationMode: DeploymentConfigurationMode;
  formState?: DeploymentFormState;
};
