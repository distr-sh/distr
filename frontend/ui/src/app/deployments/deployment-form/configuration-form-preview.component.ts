import {Component, inject, input} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {catchError, ignoreElements, Observable, of, startWith, switchMap, tap} from 'rxjs';
import {getFormDisplayedError} from '../../../util/errors';
import {AlertComponent} from '../../components/alert/alert.component';
import {ApplicationsService} from '../../services/applications.service';
import {DeploymentForm} from '../../types/deployment-form';
import {
  applyConfigurationFormVisibility,
  buildConfigurationFormGroup,
  ConfigurationFormGroup,
} from './configuration-form';
import {ConfigurationFormFieldsComponent} from './configuration-form-fields.component';

type FormSpecPreview =
  | {kind: 'empty'}
  | {kind: 'error'; error: string}
  | {kind: 'form'; form: DeploymentForm; group: ConfigurationFormGroup};

const noLockedFields: ReadonlySet<string> = new Set();

@Component({
  selector: 'app-configuration-form-preview',
  imports: [AlertComponent, ConfigurationFormFieldsComponent],
  templateUrl: './configuration-form-preview.component.html',
  host: {class: 'block'},
})
export class ConfigurationFormPreviewComponent {
  private readonly applicationsService = inject(ApplicationsService);

  public readonly formSpec = input.required<string>();

  protected readonly noErrors: ReadonlyMap<string, string> = new Map();
  protected readonly noLockedFields = noLockedFields;

  protected readonly preview = toSignal(
    toObservable(this.formSpec).pipe(
      switchMap((spec): Observable<FormSpecPreview> => {
        if (!spec.trim()) {
          return of({kind: 'empty'});
        }
        return this.applicationsService.previewFormSpec(spec).pipe(
          switchMap((form): Observable<FormSpecPreview> => {
            const group = buildConfigurationFormGroup(form.fields, form.groups, undefined);
            applyConfigurationFormVisibility(form, group, noLockedFields);
            return group.valueChanges.pipe(
              tap(() => applyConfigurationFormVisibility(form, group, noLockedFields)),
              ignoreElements(),
              startWith<FormSpecPreview>({kind: 'form', form, group})
            );
          }),
          catchError((e) =>
            of<FormSpecPreview>({
              kind: 'error',
              error: getFormDisplayedError(e) ?? 'The configuration form could not be previewed.',
            })
          )
        );
      })
    )
  );
}
