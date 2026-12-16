import {Component, input, output} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faXmark} from '@fortawesome/free-solid-svg-icons';

let nextHeadingId = 0;

/**
 * The frame of a modal. The projected content is the body, an element with `modalHeading` is appended to the
 * heading and one with `modalFooter` becomes the footer bar.
 */
@Component({
  selector: 'app-modal',
  templateUrl: './modal.component.html',
  imports: [FaIconComponent],
  host: {
    class: 'block rounded-lg bg-white shadow-sm dark:bg-gray-700',
    role: 'dialog',
    'aria-modal': 'true',
    '[attr.aria-labelledby]': 'headingId',
  },
})
export class ModalComponent {
  public readonly heading = input<string>();
  public readonly closeDisabled = input(false);
  public readonly closed = output<void>();

  protected readonly headingId = `modal-heading-${nextHeadingId++}`;
  protected readonly faXmark = faXmark;
}
