import {Component, signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {FormControl, NgControl, ReactiveFormsModule} from '@angular/forms';
import {By} from '@angular/platform-browser';
import {of, Subject, throwError} from 'rxjs';
import {vi} from 'vitest';
import {EditorComponent} from '../../components/editor.component';
import {ApplicationEntitlementsService} from '../../services/application-entitlements.service';
import {ApplicationsService} from '../../services/applications.service';
import {ArtifactEntitlementsService} from '../../services/artifact-entitlements.service';
import {ArtifactsService} from '../../services/artifacts.service';
import {AuthService} from '../../services/auth.service';
import {DeploymentTargetsService} from '../../services/deployment-targets.service';
import {FeatureFlagService} from '../../services/feature-flag.service';
import {OrganizationService} from '../../services/organization.service';
import {OverlayService} from '../../services/overlay.service';
import {DeploymentFormRenderRequest} from '../../types/deployment-form';
import {DeploymentFormComponent, DeploymentFormValue} from './deployment-form.component';

@Component({
  imports: [DeploymentFormComponent, ReactiveFormsModule],
  template: `<app-deployment-form [formControl]="deployment" [customerOrganizationId]="customerOrganizationId()" />`,
})
class HostComponent {
  readonly customerOrganizationId = signal<string | undefined>(undefined);
  readonly deployment = new FormControl<DeploymentFormValue>({applicationId: 'app', applicationVersionId: 'both'});
}

describe('Deployment configuration modes', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function setup(initial?: DeploymentFormValue, failingLoads = 0) {
    const confirmation = new Subject<boolean>();
    const confirm = vi.fn(() => confirmation);
    const versions = ['both', 'form', 'manual'].map((id) => ({id, name: id}));
    const configuration = {
      fields: [{name: 'region', type: 'text', defaultValue: 'eu', constraints: {required: true}}],
      groups: [],
    };
    const applications = {
      list: () => of([{id: 'app', type: 'docker', versions}]),
      getTemplateFile: (_: string, id: string) => of(id === 'form' ? '' : 'REGION=plain'),
      getFormConfiguration: (_: string, id: string) =>
        failingLoads-- > 0 ? throwError(() => new Error('offline')) : of(id === 'manual' ? null : configuration),
      getComposeFile: () => of(''),
      getResources: () => of([]),
    };
    const targets = {
      renderDeploymentForm: ({formState}: DeploymentFormRenderRequest) => {
        const region = formState?.['region'] ?? 'eu';
        return of({formState: {region}, lockedFields: [], errors: [], envFileData: btoa(`REGION=${region}`)});
      },
    };
    TestBed.configureTestingModule({
      providers: [
        {provide: ApplicationsService, useValue: applications},
        {provide: DeploymentTargetsService, useValue: targets},
        {provide: OverlayService, useValue: {confirm}},
        {provide: AuthService, useValue: {isCustomer: () => false, hasAnyRole: () => false}},
        {provide: FeatureFlagService, useValue: {isLicensingEnabled$: of(false), isAutoUpdatesEnabled$: of(false)}},
        {provide: ApplicationEntitlementsService, useValue: {}},
        {provide: ArtifactEntitlementsService, useValue: {}},
        {provide: ArtifactsService, useValue: {}},
        {provide: OrganizationService, useValue: {}},
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    const deployment = fixture.componentInstance.deployment;
    if (initial) deployment.setValue(initial);
    fixture.detectChanges();
    const flush = async () => {
      await vi.advanceTimersByTimeAsync(10);
      fixture.detectChanges();
    };
    await flush();
    const root: HTMLElement = fixture.nativeElement;
    return {
      confirm,
      confirmation,
      flush,
      deployment,
      customerOrganizationId: fixture.componentInstance.customerOrganizationId,
      root,
      editor: () => fixture.debugElement.query(By.directive(EditorComponent)).injector.get(NgControl).control!,
      click: async (id: string) => {
        root.querySelector<HTMLButtonElement>(`#tab-${id}`)!.click();
        await flush();
      },
      alertButtons: () => [...root.querySelectorAll<HTMLButtonElement>('app-alert button')],
      clickAlertButton: async (label: string) => {
        [...root.querySelectorAll<HTMLButtonElement>('app-alert button')]
          .find((button) => button.textContent?.trim() === label)!
          .click();
        await flush();
      },
      selectVersion: async (id: string) => {
        const select = root.querySelector<HTMLSelectElement>('#applicationVersion')!;
        select.value = id;
        select.dispatchEvent(new Event('change'));
        await flush();
      },
    };
  }

  it('starts from the plain template until an answer changes and only confirms discarded edits', async () => {
    const {root, editor, deployment, click, confirm, confirmation, flush} = await setup();
    expect(editor().disabled).toBe(true);
    expect(editor().value).toBe('REGION=eu');
    await click('manual');
    expect(deployment.value?.envFileData).toBe('REGION=plain');
    await click('form');
    expect(confirm).not.toHaveBeenCalled();

    const region = root.querySelector<HTMLInputElement>('#configuration-region')!;
    region.value = 'us';
    region.dispatchEvent(new Event('input'));
    await click('manual');
    expect(deployment.value?.envFileData).toBe('REGION=us');
    expect(deployment.value?.formState).toEqual({region: 'us'});
    editor().setValue('REGION=custom');
    await click('form');
    confirmation.next(false);
    await flush();
    expect(deployment.value?.envFileData).toBe('REGION=custom');
    await click('form');
    confirmation.next(true);
    await flush();
    expect(deployment.value?.configurationMode).toBe('form');
    expect(editor().disabled).toBe(true);
    expect(editor().value).toBe('REGION=us');
  });

  it('switches to the only available mode when a version removes the other option', async () => {
    const {root, deployment, selectVersion, click} = await setup();
    await click('manual');
    await selectVersion('form');
    expect(root.querySelector('app-pill-tab-bar')).toBeNull();
    expect(deployment.value?.configurationMode).toBe('form');
    await selectVersion('manual');
    expect(root.querySelector('app-pill-tab-bar')).toBeNull();
    expect(deployment.value?.configurationMode).toBe('manual');
    expect(deployment.value?.envFileData).toBe('REGION=plain');
  });

  it('keeps manual edits when the form reloads for another customer', async () => {
    const {deployment, editor, click, customerOrganizationId, flush} = await setup();
    await click('manual');
    editor().setValue('REGION=custom');
    customerOrganizationId.set('customer');
    await flush();
    await flush();
    expect(deployment.value?.configurationMode).toBe('manual');
    expect(deployment.value?.envFileData).toBe('REGION=custom');
  });

  it('keeps an existing manual deployment editable when the version only provides a form', async () => {
    const {deployment, click} = await setup({
      applicationId: 'app',
      applicationVersionId: 'form',
      deploymentId: 'existing',
      configurationMode: 'manual',
      envFileData: 'REGION=deployed',
    });
    expect(deployment.value?.envFileData).toBe('REGION=deployed');
    await click('form');
    await click('manual');
    expect(deployment.value?.envFileData).toBe('REGION=deployed');
  });

  it('blocks a new deployment while the form cannot be loaded and keeps its answers for the retry', async () => {
    const {deployment, alertButtons, clickAlertButton} = await setup(
      {applicationId: 'app', applicationVersionId: 'both', configurationMode: 'form', formState: {region: 'us'}},
      1
    );
    expect(deployment.value).toBeUndefined();
    expect(alertButtons().map((button) => button.textContent?.trim())).toEqual(['Retry']);
    await clickAlertButton('Retry');
    expect(alertButtons()).toEqual([]);
    expect(deployment.value?.formState).toEqual({region: 'us'});
  });

  it('edits the deployed configuration without the form and keeps the edits when a retry succeeds', async () => {
    const {root, deployment, editor, clickAlertButton} = await setup(
      {
        applicationId: 'app',
        applicationVersionId: 'form',
        deploymentId: 'existing',
        configurationMode: 'form',
        envFileData: 'REGION=deployed',
      },
      1
    );
    expect(deployment.value).toBeUndefined();
    await clickAlertButton('Edit manually');
    expect(deployment.value?.configurationMode).toBe('manual');
    expect(deployment.value?.envFileData).toBe('REGION=deployed');
    editor().setValue('REGION=custom');
    await clickAlertButton('Retry');
    expect(root.querySelector('app-pill-tab-bar')).not.toBeNull();
    expect(deployment.value?.configurationMode).toBe('manual');
    expect(deployment.value?.envFileData).toBe('REGION=custom');
  });
});
