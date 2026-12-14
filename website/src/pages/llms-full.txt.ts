import type {APIRoute} from 'astro';
import {generateDocs, siteTitle} from '~/llms-txt/generate';

export const GET: APIRoute = async context =>
  new Response(
    await generateDocs(context, {
      minify: false,
      description: `This is the full developer documentation for ${siteTitle}`,
    }),
  );
