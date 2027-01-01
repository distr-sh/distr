import {CdkConnectedOverlay, CdkOverlayOrigin} from '@angular/cdk/overlay';
import {Component, computed, ElementRef, inject, linkedSignal, signal, viewChild} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {FormControl} from '@angular/forms';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faCheck, faChevronDown} from '@fortawesome/free-solid-svg-icons';
import {SearchBarComponent} from '../components/search-bar.component';
import {I18nService} from './i18n.service';
import {LanguageService} from './language.service';
import {languageByCode, LanguageCode, languages, matchesLanguage} from './languages';

let nextId = 0;

function selectionStep(event: KeyboardEvent): number {
  switch (event.key) {
    case 'ArrowDown':
      return 1;
    case 'ArrowUp':
      return -1;
    default:
      return 0;
  }
}

@Component({
  selector: 'app-language-selector',
  templateUrl: './language-selector.component.html',
  host: {class: 'block'},
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, FaIconComponent, SearchBarComponent],
})
export class LanguageSelectorComponent {
  private readonly languageService = inject(LanguageService);
  private readonly i18n = inject(I18nService);

  protected readonly labels = this.i18n.labels({
    language: 'Language',
    searchPlaceholder: 'Search languages',
    noResults: 'No languages found.',
  });

  protected readonly listboxId = `language-selector-listbox-${nextId++}`;
  protected readonly triggerId = `${this.listboxId}-trigger`;
  protected readonly faCheck = faCheck;
  protected readonly faChevronDown = faChevronDown;

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');

  protected readonly opened = signal(false);
  protected readonly search = new FormControl('', {nonNullable: true});
  private readonly searchTerm = toSignal(this.search.valueChanges, {initialValue: ''});

  protected readonly currentLanguage = computed(() => languageByCode(this.languageService.language()));

  protected readonly options = computed(() => {
    const term = this.searchTerm();
    return languages
      .filter((language) => matchesLanguage(language, term))
      .map((language, index) => ({
        ...language,
        index,
        elementId: `${this.listboxId}-${language.code}`,
      }));
  });

  protected readonly activeIndex = linkedSignal<string, number>({
    source: () => this.searchTerm(),
    computation: () => 0,
  });

  protected readonly activeOptionId = computed(() => this.options()[this.activeIndex()]?.elementId);

  protected toggle(): void {
    if (this.opened()) {
      this.close();
    } else {
      this.open();
    }
  }

  protected open(): void {
    this.search.setValue('');
    this.activeIndex.set(languages.indexOf(this.currentLanguage()));
    this.opened.set(true);
  }

  protected close(): void {
    this.opened.set(false);
  }

  protected select(code: LanguageCode): void {
    this.languageService.setLanguage(code);
    this.close();
    this.focusTrigger();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const options = this.options();
    const step = selectionStep(event);
    if (step !== 0) {
      event.preventDefault();
      if (options.length > 0) {
        const index = (this.activeIndex() + step + options.length) % options.length;
        this.activeIndex.set(index);
        document.getElementById(options[index].elementId)?.scrollIntoView?.({block: 'nearest'});
      }
    } else if (event.key === 'Enter' && options[this.activeIndex()]) {
      event.preventDefault();
      this.select(options[this.activeIndex()].code);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      this.focusTrigger();
    } else if (event.key === 'Tab') {
      this.close();
      this.focusTrigger();
    }
  }

  // Clicks in the list must not take focus away from the search field, which receives the keyboard events.
  protected keepSearchFocus(event: MouseEvent): void {
    if (!(event.target instanceof HTMLInputElement)) {
      event.preventDefault();
    }
  }

  private focusTrigger(): void {
    this.trigger()?.nativeElement.focus();
  }
}
