import {FormControl, FormGroup} from '@angular/forms';
import {
  DeploymentForm,
  DeploymentFormAnswer,
  DeploymentFormField,
  DeploymentFormGroup,
  DeploymentFormState,
} from '../../types/deployment-form';

export type ConfigurationFormControl = FormControl<DeploymentFormAnswer>;

export type ConfigurationFormGroup = FormGroup<{[name: string]: ConfigurationFormControl | ConfigurationFormGroup}>;

export function buildConfigurationFormGroup(
  fields: DeploymentFormField[],
  groups: DeploymentFormGroup[],
  state: DeploymentFormState | undefined
): ConfigurationFormGroup {
  const group: ConfigurationFormGroup = new FormGroup({});
  for (const field of fields) {
    const value = state?.[field.name];
    group.addControl(
      field.name,
      new FormControl<DeploymentFormAnswer>(isAnswer(value) ? value : initialAnswer(field), {nonNullable: true})
    );
  }
  for (const child of groups) {
    const value = state?.[child.id];
    group.addControl(
      child.id,
      buildConfigurationFormGroup(
        child.fields,
        child.groups,
        value !== undefined && !isAnswer(value) ? value : undefined
      )
    );
  }
  return group;
}

export function applyConfigurationFormVisibility(
  form: DeploymentForm,
  root: ConfigurationFormGroup,
  lockedFields: ReadonlySet<string>
): boolean {
  let hasChanged = false;
  const visit = (
    fields: DeploymentFormField[],
    groups: DeploymentFormGroup[],
    group: ConfigurationFormGroup,
    prefix: string
  ) => {
    for (const field of fields) {
      const control = group.controls[field.name];
      const shouldEnable = !lockedFields.has(prefix + field.name);
      if (control && control.enabled !== shouldEnable) {
        hasChanged = true;
        if (shouldEnable) {
          control.enable({emitEvent: false});
        } else {
          control.disable({emitEvent: false});
        }
      }
    }
    for (const child of groups) {
      const control = group.controls[child.id];
      if (!(control instanceof FormGroup)) {
        continue;
      }
      const isVisible = !child.showIf || child.showIf.in.includes(visibleAnswer(root, child.showIf.field) ?? null);
      if (!isVisible) {
        if (control.enabled) {
          hasChanged = true;
          control.disable({emitEvent: false});
        }
        continue;
      }
      if (control.disabled) {
        hasChanged = true;
        control.enable({emitEvent: false});
      }
      visit(child.fields, child.groups, control, `${prefix}${child.id}.`);
    }
  };
  visit(form.fields, form.groups, root, '');
  return hasChanged;
}

export function configurationFormAnswers(group: ConfigurationFormGroup): DeploymentFormState {
  const state: DeploymentFormState = {};
  for (const [name, control] of Object.entries(group.controls)) {
    if (control.enabled) {
      state[name] = control instanceof FormGroup ? configurationFormAnswers(control) : control.value;
    }
  }
  return state;
}

/** Locked fields are disabled but still visible, so only a disabled group hides the answer at the path. */
function visibleAnswer(root: ConfigurationFormGroup, path: string): DeploymentFormAnswer | undefined {
  const segments = path.split('.');
  let group = root;
  for (const segment of segments.slice(0, -1)) {
    const control = group.controls[segment];
    if (!(control instanceof FormGroup) || control.disabled) {
      return undefined;
    }
    group = control;
  }
  const control = group.controls[segments[segments.length - 1]];
  return control instanceof FormControl ? control.value : undefined;
}

function initialAnswer(field: DeploymentFormField): DeploymentFormAnswer {
  if (field.defaultValue !== undefined) {
    return field.defaultValue;
  }
  switch (field.type) {
    case 'boolean':
      return false;
    case 'number':
      return null;
    default:
      return '';
  }
}

function isAnswer(value: DeploymentFormAnswer | DeploymentFormState | undefined): value is DeploymentFormAnswer {
  return value === null || (value !== undefined && typeof value !== 'object');
}
