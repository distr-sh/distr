import type {AstroIntegration} from 'astro';
import {parse, type HTMLElement} from 'node-html-parser';
import {existsSync, readFileSync, statSync} from 'node:fs';
// astro.config.mjs loads this file before the ~ alias exists
import {PAGE_TITLE_ID} from '../docs/toc';
import redirects from '../redirects.json' with {type: 'json'};

const redirectsByPath = new Map(
  Object.entries(redirects as Record<string, string>).map(([from, to]) => [
    normalize(from),
    to,
  ]),
);

function normalize(path: string) {
  return path.replace(/\/$/, '');
}

function decode(link: string) {
  const [beforeHash = '', ...rest] = link.split('#');
  const hash = rest.join('#');
  const safely = (fn: (s: string) => string, value: string) => {
    try {
      return fn(value);
    } catch {
      return value;
    }
  };
  return {
    path: safely(decodeURI, beforeHash).replace(/\?.*$/, ''),
    hash: safely(decodeURIComponent, hash),
  };
}

const hasScheme = (link: string) => /^[a-z][a-z\d+.-]*:/i.test(link);

/**
 * Fails the build when a link in the Markdown of a docs page points to a page, asset or heading
 * that does not exist in the build output, or is relative and so breaks when the page moves.
 */
export function docsLinksValidator(): AstroIntegration {
  let site: string | undefined;
  return {
    name: 'docs-links-validator',
    hooks: {
      'astro:config:done': ({config}) => {
        site = config.site && new URL(config.site).origin;
      },
      'astro:build:done': ({dir, pages, logger}) => {
        const documents = new Map<string, HTMLElement | null>();
        const documentOf = (path: string) => {
          if (!documents.has(path)) {
            const file = [`.${path}/index.html`, `.${path}.html`]
              .map(candidate => new URL(candidate, dir))
              .find(existsSync);
            documents.set(
              path,
              file ? parse(readFileSync(file, 'utf8')) : null,
            );
          }
          return documents.get(path);
        };
        // Ids inside the Markdown of a docs page plus its title, anywhere on other pages
        const idsOf = (path: string) => {
          const document = documentOf(path);
          const content = document?.querySelector('.docs-content');
          const ids = new Set(
            (content ?? document)
              ?.querySelectorAll('[id]')
              .map(element => element.id) ?? [],
          );
          if (content) ids.add(PAGE_TITLE_ID);
          return ids;
        };
        const isAsset = (path: string) => {
          try {
            return statSync(new URL(`.${path}`, dir)).isFile();
          } catch {
            return false;
          }
        };
        const pagePaths = new Set(
          pages.map(({pathname}) => normalize(`/${pathname}`)),
        );

        const problems: string[] = [];
        for (const {pathname} of pages) {
          const pagePath = normalize(`/${pathname}`);
          const content = documentOf(pagePath)?.querySelector('.docs-content');
          if (!content) continue;
          for (const anchor of content.querySelectorAll('a[href]')) {
            const href = anchor.getAttribute('href')!;
            const report = (problem: string) =>
              problems.push(`${pagePath}/: ${problem} ${href}`);
            // A protocol-relative link points to another host unless it names the site
            let link = href.startsWith('//') ? `https:${href}` : href;
            if (hasScheme(link)) {
              const url = URL.canParse(link) ? new URL(link) : undefined;
              if (!url || url.origin !== site) continue;
              link = link.slice(url.origin.length) || '/';
            }
            let {path, hash} = decode(link);
            if (path === '') path = pagePath;
            else if (!path.startsWith('/')) {
              report('relative link');
              continue;
            }
            if (isAsset(path)) continue;
            path = normalize(path);
            const visited = new Set<string>();
            while (redirectsByPath.has(path) && !visited.has(path)) {
              visited.add(path);
              const target = decode(redirectsByPath.get(path)!);
              path = normalize(target.path);
              hash = target.hash || hash;
            }
            if (!pagePaths.has(path)) report('link to a missing page');
            else if (hash && !idsOf(path).has(hash)) {
              report('link to a missing heading');
            }
          }
        }

        if (problems.length > 0) {
          problems.forEach(problem => logger.error(problem));
          throw new Error(`Found ${problems.length} invalid links in the docs`);
        }
        logger.info('All internal links in the docs are valid');
      },
    },
  };
}
