import {FormControl, FormGroup} from '@angular/forms';
import {
  DeploymentFormAnswer,
  DeploymentFormConfiguration,
  DeploymentFormField,
  DeploymentFormGroup,
  DeploymentFormState,
} from '../../types/deployment-form';

export type DeploymentFormControl = FormControl<DeploymentFormAnswer>;

export type DeploymentFormControls = FormGroup<{[name: string]: DeploymentFormControl | DeploymentFormControls}>;

export function buildDeploymentFormControls(
  fields: DeploymentFormField[],
  groups: DeploymentFormGroup[],
  state: DeploymentFormState | undefined
): DeploymentFormControls {
  const controls: DeploymentFormControls = new FormGroup({});
  for (const field of fields) {
    const value = state?.[field.name];
    controls.addControl(
      field.name,
      new FormControl<DeploymentFormAnswer>(isAnswer(value) ? value : initialAnswer(field), {nonNullable: true})
    );
  }
  for (const child of groups) {
    const value = state?.[child.id];
    controls.addControl(
      child.id,
      buildDeploymentFormControls(
        child.fields,
        child.groups,
        value !== undefined && !isAnswer(value) ? value : undefined
      )
    );
  }
  return controls;
}

export function applyDeploymentFormVisibility(
  configuration: DeploymentFormConfiguration,
  root: DeploymentFormControls,
  lockedFields: ReadonlySet<string>
): boolean {
  let hasChanged = false;
  const visit = (
    fields: DeploymentFormField[],
    groups: DeploymentFormGroup[],
    controls: DeploymentFormControls,
    prefix: string
  ) => {
    for (const field of fields) {
      const control = controls.controls[field.name];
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
      const control = controls.controls[child.id];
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
  visit(configuration.fields, configuration.groups, root, '');
  return hasChanged;
}

export function resetDeploymentFormControls(
  configuration: DeploymentFormConfiguration,
  root: DeploymentFormControls,
  lockedFields: ReadonlySet<string>
) {
  const visit = (
    fields: DeploymentFormField[],
    groups: DeploymentFormGroup[],
    controls: DeploymentFormControls,
    prefix: string
  ) => {
    for (const field of fields) {
      const control = controls.controls[field.name];
      if (control instanceof FormControl && !lockedFields.has(prefix + field.name)) {
        control.setValue(initialAnswer(field), {emitEvent: false});
      }
    }
    for (const child of groups) {
      const control = controls.controls[child.id];
      if (control instanceof FormGroup) {
        visit(child.fields, child.groups, control, `${prefix}${child.id}.`);
      }
    }
  };
  visit(configuration.fields, configuration.groups, root, '');
  applyDeploymentFormVisibility(configuration, root, lockedFields);
}

export function deploymentFormAnswers(controls: DeploymentFormControls): DeploymentFormState {
  const state: DeploymentFormState = {};
  for (const [name, control] of Object.entries(controls.controls)) {
    if (control.enabled) {
      state[name] = control instanceof FormGroup ? deploymentFormAnswers(control) : control.value;
    }
  }
  return state;
}

/** Locked fields are disabled but still visible, so only a disabled group hides the answer at the path. */
function visibleAnswer(root: DeploymentFormControls, path: string): DeploymentFormAnswer | undefined {
  const segments = path.split('.');
  let controls = root;
  for (const segment of segments.slice(0, -1)) {
    const control = controls.controls[segment];
    if (!(control instanceof FormGroup) || control.disabled) {
      return undefined;
    }
    controls = control;
  }
  const control = controls.controls[segments[segments.length - 1]];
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
