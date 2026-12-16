import type {AstroIntegration, AstroIntegrationLogger} from 'astro';
import {fileURLToPath} from 'node:url';
import * as pagefind from 'pagefind';

function assertNoErrors<T extends {errors: string[]}>(
  response: T,
  logger: AstroIntegrationLogger,
): T {
  if (response.errors.length > 0) {
    response.errors.forEach(error => logger.error(error));
    throw new Error('Pagefind failed to build the search index');
  }
  return response;
}

/**
 * Indexes the built site for the search in the header. Only the content inside an element with
 * data-pagefind-body is indexed, which SiteLayout and DocsLayout set on main.
 */
export function pagefindIndex(): AstroIntegration {
  return {
    name: 'pagefind',
    hooks: {
      'astro:build:done': async ({dir, logger}) => {
        try {
          const {index} = assertNoErrors(await pagefind.createIndex(), logger);
          const {page_count} = assertNoErrors(
            await index!.addDirectory({path: fileURLToPath(dir)}),
            logger,
          );
          assertNoErrors(
            await index!.writeFiles({
              outputPath: fileURLToPath(new URL('./pagefind/', dir)),
            }),
            logger,
          );
          logger.info(`Indexed ${page_count} pages`);
        } finally {
          await pagefind.close();
        }
      },
    },
  };
}
