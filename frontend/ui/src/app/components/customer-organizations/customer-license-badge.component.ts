import {NgPlural, NgPluralCase} from '@angular/common';
import {Component, computed, input} from '@angular/core';
import {customerLicenseStatusVariant} from './customer-list-display';
import {CustomerLicenseSummary} from './customer-list-mappers';

@Component({
  selector: 'app-customer-license-badge',
  imports: [NgPlural, NgPluralCase],
  host: {class: 'distr-badge', '[class]': 'variantClass()'},
  template: `
    @let value = license();
    @switch (value.status) {
      @case ('no_license') {
        No license
      }
      @case ('expired') {
        <ng-container [ngPlural]="value.days">
          <ng-template ngPluralCase="=0">Expired today</ng-template>
          <ng-template ngPluralCase="=1">Expired 1 day ago</ng-template>
          <ng-template ngPluralCase="other">Expired {{ value.days }} days ago</ng-template>
        </ng-container>
      }
      @case ('expiring') {
        <ng-container [ngPlural]="value.days">
          <ng-template ngPluralCase="=0">Expires today</ng-template>
          <ng-template ngPluralCase="=1">Expires in 1 day</ng-template>
          <ng-template ngPluralCase="other">Expires in {{ value.days }} days</ng-template>
        </ng-container>
      }
      @case ('valid') {
        Valid
      }
    }
  `,
})
export class CustomerLicenseBadgeComponent {
  public readonly license = input.required<CustomerLicenseSummary>();
  protected readonly variantClass = computed(
    () => `distr-badge-${customerLicenseStatusVariant(this.license().status)}`
  );
}
