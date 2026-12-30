import {ChangeDetectionStrategy, Component, computed, input, output} from '@angular/core';
import {FormGroup, ReactiveFormsModule} from '@angular/forms';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faRotate} from '@fortawesome/free-solid-svg-icons';
import {AutotrimDirective} from '../../directives/autotrim.directive';
import {DeploymentFormField, DeploymentFormGroup} from '../../types/deployment-form';
import {DeploymentFormControls} from './deployment-form-controls';

@Component({
  selector: 'app-deployment-form-fields',
  imports: [ReactiveFormsModule, AutotrimDirective, FaIconComponent, DeploymentFormFieldsComponent],
  // The groups show and hide by the enabled state of their controls, which no signal tracks.
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './deployment-form-fields.component.html',
  host: {class: 'block'},
})
export class DeploymentFormFieldsComponent {
  public readonly fields = input.required<DeploymentFormField[]>();
  public readonly groups = input.required<DeploymentFormGroup[]>();
  public readonly group = input.required<DeploymentFormControls>();
  public readonly prefix = input('');
  public readonly errors = input.required<ReadonlyMap<string, string>>();
  public readonly lockedFields = input.required<ReadonlySet<string>>();
  public readonly secretKeys = input.required<string[]>();
  public readonly licenseKeyNames = input.required<string[]>();
  /** A preview belongs to no deployment, so there are no secrets or license keys to choose from. */
  public readonly isPreview = input(false);
  public readonly canRefreshChoices = input(false);
  public readonly isRefreshingChoices = input(false);
  public readonly refreshChoices = output<void>();

  protected readonly faRotate = faRotate;

  protected readonly fieldViews = computed(() =>
    this.fields().map((field) => {
      const path = this.prefix() + field.name;
      return {
        field,
        id: `configuration-${path.replaceAll('.', '-')}`,
        error: this.errors().get(path),
        isLocked: this.lockedFields().has(path),
      };
    })
  );

  protected readonly groupViews = computed(() =>
    this.groups().flatMap((group) => {
      const control = this.group().controls[group.id];
      return control instanceof FormGroup ? [{group, control, prefix: `${this.prefix()}${group.id}.`}] : [];
    })
  );
}
