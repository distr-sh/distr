import {getCollection, render, type RenderResult} from 'astro:content';
import type {BlogPostConfig} from '../content.config';
import type {Post} from '../types';

// A post with a future publishDate gets no page and no listing in a production build, so it can be
// merged ahead of its launch day. The site has to be rebuilt on that day to publish it.
const isPublished = (publishDate: Date) =>
  import.meta.env.DEV || publishDate <= new Date();

const load = async function (): Promise<Array<Post>> {
  return (
    await getCollection('blog', post => isPublished(post.data.publishDate))
  )
    .map(
      post =>
        ({
          data: post.data as BlogPostConfig,
          rendered: render(post) as Promise<RenderResult>,
        }) as Post,
    )
    .sort((a, b) => {
      const dateA = a.data.publishDate
        ? new Date(a.data.publishDate).valueOf()
        : 0;
      const dateB = b.data.publishDate
        ? new Date(b.data.publishDate).valueOf()
        : 0;
      return dateB - dateA;
    });
};

let _posts: Array<Post>;

export const getSortedPosts = async (): Promise<Array<Post>> => {
  if (!_posts) {
    _posts = await load();
  }

  return _posts;
};
