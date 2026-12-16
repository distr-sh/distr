import type {APIRoute} from 'astro';
import {generateDocs, siteTitle} from '~/llms-txt/generate';

export const GET: APIRoute = async context =>
  new Response(
    await generateDocs(context, {
      minify: true,
      description: `This is the abridged developer documentation for ${siteTitle}`,
    }),
  );
