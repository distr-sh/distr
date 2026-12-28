import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import {of} from 'rxjs';
import {AuthService} from '../services/auth.service';
import {CreatedAccessTokenStore} from '../services/created-access-token.service';
import {OverlayService} from '../services/overlay.service';
import {ServiceAccountsService} from '../services/service-accounts.service';
import {ServiceAccount} from '../types/service-account';
import {ServiceAccountDetailComponent} from './service-account-detail.component';

const key = 'distr-2LTMfjV5xU8sJfF1M0hIm8_secret';

const pipeline: ServiceAccount = {
  id: '11111111-1111-1111-1111-111111111111',
  createdAt: '2026-01-01T00:00:00Z',
  name: 'pipeline',
  accessToken: {
    id: '22222222-2222-2222-2222-222222222222',
    keyId: 'distr-2LTMfjV5xU8',
    createdAt: '2026-01-01T00:00:00Z',
    scopes: ['registry:read'],
    secrets: [{slot: 1, createdAt: '2026-01-01T00:00:00Z'}],
  },
};

const sibling: ServiceAccount = {
  ...pipeline,
  id: '33333333-3333-3333-3333-333333333333',
  name: 'sibling',
  accessToken: {...pipeline.accessToken, id: '44444444-4444-4444-4444-444444444444'},
};

describe('ServiceAccountDetailComponent', () => {
  let httpTesting: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{path: 'service-accounts/:serviceAccountId', component: ServiceAccountDetailComponent}]),
        {provide: AuthService, useValue: {getClaims: () => ({role: 'admin'})}},
        {provide: OverlayService, useValue: {confirm: () => of(false)}},
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => httpTesting.verify());

  async function respond(serviceAccounts: ServiceAccount[]) {
    harness.detectChanges();
    httpTesting.expectOne('/api/v1/service-accounts').flush(serviceAccounts);
    // whenStable() alone resolves before the promises chained to the response have settled.
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  function rendered() {
    return harness.routeNativeElement?.textContent ?? '';
  }

  it('keeps a new key on screen across a refresh but never shows it for another service account', async () => {
    TestBed.inject(CreatedAccessTokenStore).put({...pipeline.accessToken, key});

    await harness.navigateByUrl(`/service-accounts/${pipeline.id}`);
    await respond([pipeline, sibling]);
    expect(rendered()).toContain(key);

    const refreshed = TestBed.inject(ServiceAccountsService).refresh();
    await respond([structuredClone(pipeline), sibling]);
    await refreshed;
    expect(rendered()).toContain(key);

    await harness.navigateByUrl(`/service-accounts/${sibling.id}`);
    expect(rendered()).toContain('sibling');
    expect(rendered()).not.toContain(key);
  });
});
