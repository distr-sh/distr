import {CdkOverlayOrigin} from '@angular/cdk/overlay';
import {Component, computed, inject, input} from '@angular/core';
import {RouterLink, RouterLinkActive} from '@angular/router';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {I18nService} from '../../i18n/i18n.service';
import {NavigationEntry} from '../../navigation/navigation';
import {SidebarService} from '../../services/sidebar.service';
import {PlanBadgeComponent} from '../plan-badge.component';
import {PlanHintOverlayComponent} from '../plan-hint-overlay.component';

@Component({
  selector: 'app-side-bar-item',
  templateUrl: './side-bar-item.component.html',
  styleUrl: './side-bar-item.component.scss',
  imports: [
    RouterLink,
    RouterLinkActive,
    FaIconComponent,
    CdkOverlayOrigin,
    PlanBadgeComponent,
    PlanHintOverlayComponent,
  ],
})
export class SideBarItemComponent {
  public readonly entry = input.required<NavigationEntry>();

  protected readonly sidebar = inject(SidebarService);
  private readonly i18n = inject(I18nService);

  protected readonly linkTitle = computed(() => {
    const item = this.entry();
    if (item.kind !== 'link' || !item.shortcut) {
      return null;
    }
    return this.i18n.translate('Go to {label} (G then {shortcut})', {
      label: item.label,
      shortcut: item.shortcut.toUpperCase(),
    });
  });

  protected readonly lockedTitle = computed(() => {
    const item = this.entry();
    if (item.kind !== 'locked') {
      return null;
    }
    const plan = item.plan.charAt(0).toUpperCase() + item.plan.slice(1);
    return this.i18n.translate('Upgrade to {plan} to enable {label}', {plan, label: item.label.toLowerCase()});
  });
}
