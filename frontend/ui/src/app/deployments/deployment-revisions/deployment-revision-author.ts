import {DeploymentRevisionResponse} from '@distr-sh/distr-sdk';
import {actorAuthor, Author, AuthorContext} from '../../services/author.service';

export function deploymentRevisionAuthor(
  {createdBy}: DeploymentRevisionResponse,
  context: AuthorContext
): Author | undefined {
  return actorAuthor(
    createdBy && {...createdBy, name: createdBy.name || createdBy.email, imageUrl: createdBy.imageId},
    context
  );
}
