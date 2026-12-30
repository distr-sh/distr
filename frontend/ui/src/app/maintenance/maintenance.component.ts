import {Component, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faScrewdriverWrench} from '@fortawesome/free-solid-svg-icons';
import {timer} from 'rxjs';
import {AuthPageComponent} from '../components/auth-page/auth-page.component';
import {I18nService} from '../i18n/i18n.service';
import {MaintenanceService} from '../services/maintenance.service';

const POLL_INTERVAL_MS = 5000;

@Component({
  selector: 'app-maintenance',
  imports: [FaIconComponent, AuthPageComponent],
  templateUrl: './maintenance.component.html',
})
export class MaintenanceComponent {
  private readonly maintenance = inject(MaintenanceService);
  private readonly i18n = inject(I18nService);

  protected readonly faScrewdriverWrench = faScrewdriverWrench;
  protected readonly checking = signal(false);
  protected readonly labels = this.i18n.labels({
    heading: "We'll be right back",
    message:
      'Distr is temporarily unavailable while we perform maintenance. This page will reconnect automatically as soon as the service is back.',
    liveUpdates: 'For live updates, check our',
    statusPage: 'status page',
    checking: 'Checking…',
    reload: 'Reload',
  });

  constructor() {
    timer(0, POLL_INTERVAL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.check());
  }

  protected async check(): Promise<void> {
    if (this.checking()) {
      return;
    }
    this.checking.set(true);
    try {
      if (await this.maintenance.checkReady()) {
        this.maintenance.recover();
      }
    } finally {
      this.checking.set(false);
    }
  }
}
