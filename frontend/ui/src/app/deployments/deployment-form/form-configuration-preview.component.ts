import {Component, computed, inject, input} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {catchError, ignoreElements, Observable, of, startWith, switchMap, tap} from 'rxjs';
import {getFormDisplayedError} from '../../../util/errors';
import {AlertComponent} from '../../components/alert/alert.component';
import {ApplicationsService} from '../../services/applications.service';
import {DeploymentFormConfiguration} from '../../types/deployment-form';
import {
  applyDeploymentFormVisibility,
  buildDeploymentFormControls,
  DeploymentFormControls,
} from './deployment-form-controls';
import {DeploymentFormFieldsComponent} from './deployment-form-fields.component';

type FormConfigurationPreview =
  | {kind: 'empty'}
  | {kind: 'error'; error: string}
  | {kind: 'form'; configuration: DeploymentFormConfiguration; controls: DeploymentFormControls};

const noLockedFields: ReadonlySet<string> = new Set();

@Component({
  selector: 'app-form-configuration-preview',
  imports: [AlertComponent, DeploymentFormFieldsComponent],
  templateUrl: './form-configuration-preview.component.html',
  host: {class: 'block'},
})
export class FormConfigurationPreviewComponent {
  private readonly applicationsService = inject(ApplicationsService);

  public readonly applicationId = input.required<string>();
  public readonly applicationVersionId = input.required<string>();

  protected readonly noErrors: ReadonlyMap<string, string> = new Map();
  protected readonly noLockedFields = noLockedFields;

  private readonly ids = computed(() => ({
    applicationId: this.applicationId(),
    applicationVersionId: this.applicationVersionId(),
  }));

  protected readonly preview = toSignal(
    toObservable(this.ids).pipe(
      switchMap(({applicationId, applicationVersionId}) =>
        this.applicationsService.getFormConfiguration(applicationId, applicationVersionId).pipe(
          switchMap((configuration): Observable<FormConfigurationPreview> => {
            if (!configuration) {
              return of({kind: 'empty'});
            }
            const controls = buildDeploymentFormControls(configuration.fields, configuration.groups, undefined);
            applyDeploymentFormVisibility(configuration, controls, noLockedFields);
            return controls.valueChanges.pipe(
              tap(() => applyDeploymentFormVisibility(configuration, controls, noLockedFields)),
              ignoreElements(),
              startWith<FormConfigurationPreview>({kind: 'form', configuration, controls})
            );
          }),
          catchError((e) =>
            of<FormConfigurationPreview>({
              kind: 'error',
              error: getFormDisplayedError(e) ?? 'The configuration form could not be previewed.',
            })
          )
        )
      )
    )
  );
}
