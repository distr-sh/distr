import {ChangeDetectionStrategy, Component, computed, effect, input, linkedSignal, output, signal} from '@angular/core';
import {FormControl, FormGroup, ReactiveFormsModule} from '@angular/forms';
import {Application, ApplicationVersion, ApplicationVersionResource} from '@distr-sh/distr-sdk';
import {EditorComponent} from '../components/editor.component';
import {ModalComponent} from '../components/modal/modal.component';
import {TabBarComponent, TabItem} from '../components/tab-bar.component';
import {ConfigurationFormPreviewComponent} from '../deployments/deployment-form/configuration-form-preview.component';
import {InnerMarkdownDirective} from '../directives/inner-markdown.directive';

type VersionDetailTab =
  'link' | 'compose' | 'environment' | 'basevalues' | 'customervalues' | 'form' | `resource-${number}`;

export interface ApplicationVersionDetail {
  application: Application;
  version: ApplicationVersion;
  linkTemplate: string;
  formSpec: string | null;
  kubernetes?: {
    baseValues: string | null;
    template: string | null;
  };
  docker?: {
    compose: string | null;
    template: string | null;
  };
  resources: ApplicationVersionResource[];
}

@Component({
  selector: 'app-application-version-detail-modal',
  templateUrl: './application-version-detail-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ReactiveFormsModule,
    EditorComponent,
    InnerMarkdownDirective,
    TabBarComponent,
    ModalComponent,
    ConfigurationFormPreviewComponent,
  ],
})
export class ApplicationVersionDetailModalComponent {
  versionDetail = input.required<ApplicationVersionDetail>();
  closed = output<void>();
  activeTab = linkedSignal<VersionDetailTab>(() =>
    this.versionDetail().application.type === 'docker' ? 'compose' : 'link'
  );
  protected readonly formSpecPreview = signal(true);
  protected readonly tabs = computed<TabItem<VersionDetailTab>[]>(() => {
    const {application, resources, formSpec} = this.versionDetail();
    return [
      {id: 'link', label: 'General'},
      ...(application.type === 'docker'
        ? [
            {id: 'compose' as const, label: 'Docker Compose File'},
            {id: 'environment' as const, label: 'Template for Environment File'},
          ]
        : application.type === 'kubernetes'
          ? [
              {id: 'basevalues' as const, label: 'Base Values'},
              {id: 'customervalues' as const, label: 'Template for Customer Values'},
            ]
          : []),
      ...(formSpec ? [{id: 'form' as const, label: 'Configuration Form'}] : []),
      ...resources.map((resource, index) => ({id: `resource-${index}` as const, label: resource.name})),
    ];
  });

  versionDetailsForm = new FormGroup({
    name: new FormControl(''),
    linkTemplate: new FormControl(''),
    formSpec: new FormControl(''),
    kubernetes: new FormGroup({
      chartUrl: new FormControl(''),
      chartName: new FormControl(''),
      chartVersion: new FormControl(''),
      baseValues: new FormControl(''),
      template: new FormControl(''),
    }),
    docker: new FormGroup({
      compose: new FormControl(''),
      template: new FormControl(''),
    }),
  });

  constructor() {
    this.versionDetailsForm.disable();

    effect(() => {
      const detail = this.versionDetail();
      this.versionDetailsForm.patchValue({
        linkTemplate: detail.linkTemplate,
        formSpec: detail.formSpec,
        kubernetes: {
          ...detail.kubernetes,
          chartUrl: detail.version.chartUrl,
          chartName: detail.version.chartName,
          chartVersion: detail.version.chartVersion,
        },
        docker: detail.docker,
      });
    });
  }

  close() {
    this.closed.emit();
  }
}
