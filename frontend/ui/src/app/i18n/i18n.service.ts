import {computed, inject, Injectable, Signal} from '@angular/core';
import {LanguageService} from './language.service';
import {LanguageCode} from './languages';
import {zhCN} from './zh-CN';

const catalogs: Readonly<Record<LanguageCode, Readonly<Record<string, string>>>> = {
  en: {},
  'zh-CN': zhCN,
};

export type TranslationParams = Readonly<Record<string, string | number>>;

@Injectable({providedIn: 'root'})
export class I18nService {
  private readonly languageService = inject(LanguageService);

  private readonly messages = computed(() => catalogs[this.languageService.language()]);

  /**
   * Translates a message key. The key is the English source text, so a missing translation
   * falls back to English without maintaining a separate English catalog.
   */
  public translate(key: string, params?: TranslationParams): string {
    const template = Object.hasOwn(this.messages(), key) ? this.messages()[key] : key;
    if (!params) {
      return template;
    }
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
      Object.hasOwn(params, name) ? String(params[name]) : match
    );
  }

  /**
   * Returns a signal with the translations of a set of messages, keyed by the caller's property names.
   * Components read the properties in their template, which keeps the template free of translation calls.
   */
  public labels<T extends Record<string, string>>(messages: T): Signal<{[K in keyof T]: string}> {
    return computed(() => {
      const result: Record<string, string> = {};
      for (const [name, key] of Object.entries(messages)) {
        result[name] = this.translate(key);
      }
      return result as {[K in keyof T]: string};
    });
  }
}
