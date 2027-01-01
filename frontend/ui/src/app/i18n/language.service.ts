import {Injectable, signal} from '@angular/core';
import {defaultLanguage, isLanguageCode, LanguageCode} from './languages';

export const LANGUAGE_STORAGE_KEY = 'distr.language';

@Injectable({providedIn: 'root'})
export class LanguageService {
  private readonly selected = signal<LanguageCode>(readStoredLanguage());

  public readonly language = this.selected.asReadonly();

  constructor() {
    applyDocumentLanguage(this.selected());
  }

  public setLanguage(language: LanguageCode): void {
    if (this.selected() === language) {
      return;
    }
    this.selected.set(language);
    applyDocumentLanguage(language);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // The preference still applies for the current session when storage is unavailable.
    }
  }
}

function readStoredLanguage(): LanguageCode {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguageCode(stored) ? stored : defaultLanguage;
  } catch {
    return defaultLanguage;
  }
}

function applyDocumentLanguage(language: LanguageCode): void {
  document.documentElement.lang = language;
}
