import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {
  Application,
  ApplicationVersion,
  ApplicationVersionResource,
  PatchApplicationRequest,
} from '@distr-sh/distr-sdk';
import {catchError, firstValueFrom, map, Observable, of, switchMap, tap, throwError} from 'rxjs';
import {DeploymentFormConfiguration} from '../types/deployment-form';
import {DefaultReactiveList} from './cache';
import {CrudService} from './interfaces';

export interface ApplicationVersionTemplates {
  template?: string | null;
  formConfiguration?: string | null;
  formTemplate?: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class ApplicationsService implements CrudService<Application> {
  private readonly httpClient = inject(HttpClient);

  private readonly applicationsUrl = '/api/v1/applications';
  private readonly cache = new DefaultReactiveList(() => this.httpClient.get<Application[]>(this.applicationsUrl));

  list(): Observable<Application[]> {
    return this.cache.get();
  }

  refresh(): Promise<Application[]> {
    return this.cache.refresh();
  }

  get(applicationId: string): Observable<Application> {
    return this.httpClient
      .get<Application>(`${this.applicationsUrl}/${applicationId}`)
      .pipe(tap((it) => this.cache.save(it)));
  }

  watch(applicationId: string): Observable<Application | undefined> {
    return this.get(applicationId).pipe(
      switchMap(() => this.list().pipe(map((applications) => applications.find((a) => a.id === applicationId))))
    );
  }

  create(application: Application): Observable<Application> {
    return this.httpClient.post<Application>(this.applicationsUrl, application).pipe(tap((it) => this.cache.save(it)));
  }

  update(application: Application): Observable<Application> {
    return this.httpClient
      .put<Application>(`${this.applicationsUrl}/${application.id}`, application)
      .pipe(tap((it) => this.cache.save(it)));
  }

  patch(applicationId: string, patch: PatchApplicationRequest): Observable<Application> {
    return this.httpClient
      .patch<Application>(`${this.applicationsUrl}/${applicationId}`, patch)
      .pipe(tap((it) => this.cache.save(it)));
  }

  delete(application: Application): Observable<void> {
    return this.httpClient
      .delete<void>(`${this.applicationsUrl}/${application.id}`)
      .pipe(tap(() => this.cache.remove(application)));
  }

  getTemplateFile(applicationId: string, versionId: string): Observable<string | null> {
    return this.getFile(applicationId, versionId, 'template-file');
  }

  getFormConfigurationFile(applicationId: string, versionId: string): Observable<string | null> {
    return this.getFile(applicationId, versionId, 'form-configuration-file').pipe(map((file) => file || null));
  }

  getFormTemplateFile(applicationId: string, versionId: string): Observable<string | null> {
    return this.getFile(applicationId, versionId, 'form-template-file').pipe(map((file) => file || null));
  }

  getFormConfiguration(applicationId: string, versionId: string): Observable<DeploymentFormConfiguration | null> {
    return this.httpClient
      .get<DeploymentFormConfiguration>(
        `${this.applicationsUrl}/${applicationId}/versions/${versionId}/form-configuration`
      )
      .pipe(catchError((e) => (e instanceof HttpErrorResponse && e.status == 404 ? of(null) : throwError(() => e))));
  }

  getValuesFile(applicationId: string, versionId: string): Observable<string | null> {
    return this.getFile(applicationId, versionId, 'values-file');
  }

  getComposeFile(applicationId: string, versionId: string): Observable<string | null> {
    return this.getFile(applicationId, versionId, 'compose-file');
  }

  getResources(applicationId: string, versionId: string): Observable<ApplicationVersionResource[]> {
    return this.httpClient.get<ApplicationVersionResource[]>(
      `${this.applicationsUrl}/${applicationId}/versions/${versionId}/resources`
    );
  }

  private getFile(applicationId: string, versionId: string, file: string): Observable<string | null> {
    return this.httpClient
      .get(`${this.applicationsUrl}/${applicationId}/versions/${versionId}/${file}`, {responseType: 'text'})
      .pipe(
        catchError((e) => {
          if (e instanceof HttpErrorResponse && e.status == 404) {
            return of(null);
          } else {
            return throwError(() => e);
          }
        })
      );
  }

  createApplicationVersionForDocker(
    application: Application,
    applicationVersion: ApplicationVersion,
    compose: string,
    templates: ApplicationVersionTemplates
  ): Observable<ApplicationVersion> {
    const formData = new FormData();
    formData.append('composefile', new Blob([compose], {type: 'application/yaml'}));
    return this.doCreateVersion(application, applicationVersion, formData, templates);
  }

  createApplicationVersionForKubernetes(
    application: Application,
    applicationVersion: ApplicationVersion,
    baseValues: string | null | undefined,
    templates: ApplicationVersionTemplates
  ): Observable<ApplicationVersion> {
    const formData = new FormData();
    if (baseValues) {
      formData.append('valuesfile', new Blob([baseValues], {type: 'application/yaml'}));
    }
    return this.doCreateVersion(application, applicationVersion, formData, templates);
  }

  private doCreateVersion(
    application: Application,
    applicationVersion: ApplicationVersion,
    formData: FormData,
    {template, formConfiguration, formTemplate}: ApplicationVersionTemplates
  ) {
    if (template) {
      formData.append('templatefile', new Blob([template], {type: 'application/yaml'}));
    }
    if (formConfiguration?.trim()) {
      formData.append('formconfigurationfile', new Blob([formConfiguration], {type: 'application/yaml'}));
    }
    if (formTemplate?.trim()) {
      formData.append('formtemplatefile', new Blob([formTemplate], {type: 'application/yaml'}));
    }
    formData.append('applicationversion', JSON.stringify(applicationVersion));
    return this.httpClient
      .post<ApplicationVersion>(`${this.applicationsUrl}/${application.id}/versions`, formData)
      .pipe(switchMap((it) => this.get(application.id!).pipe(map(() => it))));
  }

  updateApplicationVersion(app: Application, version: ApplicationVersion): Observable<ApplicationVersion> {
    return this.httpClient
      .put<ApplicationVersion>(`${this.applicationsUrl}/${app.id}/versions/${version.id}`, version)
      .pipe(switchMap((it) => this.get(app.id!).pipe(map(() => it))));
  }

  deleteApplicationVersion(app: Application, version: ApplicationVersion): Observable<void> {
    return this.httpClient
      .delete<void>(`${this.applicationsUrl}/${app.id}/versions/${version.id}`)
      .pipe(switchMap(() => this.get(app.id!).pipe(map(() => undefined))));
  }

  /**
   * Deletes the versions one after another, skipping those the server refuses to delete, and returns them with the
   * error the server gave.
   */
  async deleteApplicationVersions(
    app: Application,
    versions: ApplicationVersion[]
  ): Promise<{version: ApplicationVersion; error: unknown}[]> {
    const failed: {version: ApplicationVersion; error: unknown}[] = [];
    for (const version of versions) {
      try {
        await firstValueFrom(this.httpClient.delete<void>(`${this.applicationsUrl}/${app.id}/versions/${version.id}`));
      } catch (error) {
        failed.push({version, error});
      }
    }
    await firstValueFrom(this.get(app.id!));
    return failed;
  }

  public patchImage(artifactsId: string, imageId: string) {
    return this.httpClient
      .patch<Application>(`${this.applicationsUrl}/${artifactsId}/image`, {imageId})
      .pipe(tap((it) => this.cache.save(it)));
  }

  public patchTitleImage(applicationId: string, imageId: string) {
    return this.httpClient
      .patch<Application>(`${this.applicationsUrl}/${applicationId}/title-image`, {imageId})
      .pipe(tap((it) => this.cache.save(it)));
  }
}
