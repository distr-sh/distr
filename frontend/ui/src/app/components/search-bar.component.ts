import {Component, ElementRef, input, viewChild} from '@angular/core';
import {FormControl, ReactiveFormsModule} from '@angular/forms';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faMagnifyingGlass} from '@fortawesome/free-solid-svg-icons';
import {isEditable} from '../../util/keyboard';
import {AutofocusDirective} from '../directives/autofocus.directive';
import {AutotrimDirective} from '../directives/autotrim.directive';

let nextId = 0;

function isBehindOverlay(element: Element): boolean {
  const backdrops = document.querySelectorAll('.cdk-overlay-backdrop');
  const backdrop = backdrops.item(backdrops.length - 1);
  if (!backdrop) {
    return false;
  }
  // The CDK prepends the backdrop to the overlay host when it renders the overlay as a popover and
  // inserts it right before the host when the browser lacks the Popover API.
  const overlay = backdrop.closest('.cdk-overlay-popover') ?? backdrop.nextElementSibling;
  return !overlay?.contains(element);
}

@Component({
  selector: 'app-search-bar',
  imports: [ReactiveFormsModule, FaIconComponent, AutofocusDirective, AutotrimDirective],
  host: {
    class: 'block w-full md:max-w-md',
    '(document:keydown)': 'onDocumentKeydown($event)',
  },
  template: `
    <div class="relative" role="search">
      <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
        <fa-icon [icon]="faMagnifyingGlass" class="text-gray-500 dark:text-gray-400" />
      </div>
      <label [for]="id" class="sr-only">{{ searchLabel() }}</label>
      <input
        #input
        [id]="id"
        [formControl]="control()"
        [placeholder]="placeholder()"
        [autofocus]="autofocus()"
        [attr.aria-keyshortcuts]="hotkey() ? '/' : null"
        [attr.role]="listboxId() ? 'combobox' : null"
        [attr.aria-controls]="listboxId() ?? null"
        [attr.aria-expanded]="listboxId() ? true : null"
        [attr.aria-autocomplete]="listboxId() ? 'list' : null"
        [attr.aria-activedescendant]="activeOptionId() ?? null"
        (keydown.escape)="$event.preventDefault(); input.blur()"
        autotrim
        type="search"
        class="peer distr-input p-2 pl-10 placeholder-shown:pr-10" />
      @if (hotkey()) {
        <div
          class="pointer-events-none absolute inset-y-0 right-0 hidden items-center pr-3 peer-placeholder-shown:flex peer-focus:hidden">
          <kbd class="distr-kbd">/</kbd>
        </div>
      }
    </div>
  `,
})
export class SearchBarComponent {
  public readonly control = input.required<FormControl>();
  public readonly placeholder = input.required<string>();
  public readonly searchLabel = input('Search');
  public readonly autofocus = input(false);
  public readonly hotkey = input(true);
  /** Makes the input a combobox for the listbox with this id, whose options the user moves through from the input. */
  public readonly listboxId = input<string>();
  public readonly activeOptionId = input<string>();

  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');

  // the label needs an id to point at, and more than one search bar can be on the page at a time
  protected readonly id = `search-bar-${nextId++}`;
  protected readonly faMagnifyingGlass = faMagnifyingGlass;

  public focus(): void {
    this.input().nativeElement.focus();
  }

  /** Focuses the first visible search bar of the topmost layer when "/" is pressed outside of a text field. */
  protected onDocumentKeydown(event: KeyboardEvent): void {
    const input = this.input().nativeElement;
    if (
      !this.hotkey() ||
      event.defaultPrevented ||
      event.key !== '/' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      isEditable(event.target) ||
      isBehindOverlay(input) ||
      !input.checkVisibility()
    ) {
      return;
    }
    // Also tells the other search bars on the page, whose listeners run after this one, that the key
    // is handled, and keeps the "/" from being typed into the input that just got focus.
    event.preventDefault();
    input.focus();
  }
}
