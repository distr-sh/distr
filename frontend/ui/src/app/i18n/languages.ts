export type LanguageCode = 'en' | 'zh-CN';

export interface Language {
  code: LanguageCode;
  /** The name of the language in the language itself. */
  label: string;
  /** Terms that match this language in the selector. Every term is matched by prefix. */
  searchTerms: readonly string[];
}

export const defaultLanguage: LanguageCode = 'en';

export const languages: readonly Language[] = [
  {code: 'en', label: 'English', searchTerms: ['en', 'english']},
  {
    code: 'zh-CN',
    label: '简体中文',
    searchTerms: ['zh', 'zh-cn', 'zh-hans', 'chinese', 'zhongwen', '中文', '简体中文', '简体'],
  },
];

export function isLanguageCode(value: string | null): value is LanguageCode {
  return languages.some((language) => language.code === value);
}

export function languageByCode(code: LanguageCode): Language {
  return languages.find((language) => language.code === code) ?? languages[0];
}

export function matchesLanguage(language: Language, searchTerm: string): boolean {
  const term = searchTerm.trim().toLowerCase();
  return term === '' || language.searchTerms.some((search) => search.startsWith(term));
}
