import { senderAddresses } from "../messages/senders.js";
import { capabilities, scope, type Caller } from "../access/registry.js";
import { activeProduct } from "../messages/catalog.js";
import { fields } from "../messages/engine.js";
import { maxCopiesPerList, variableSchema } from "./openapi.js";

import { specFor } from "../access/binding.js";
import { grantId } from "../access/proposal.js";
export type PublishedContent = { id: string; base: string; active: number };
export function describeTemplates(
  caller: Caller,
  published: PublishedContent[],
) {
  const { app } = caller;
  const spec = specFor(app);
  const { organization, project, application, environment, templates } =
    capabilities(caller);
  return {
    templates: templates.flatMap(
      ({ sender, key, version, locales, schedule, replyProfiles }) =>
        locales.flatMap((locale) => {
          const product =
            app.catalog && activeProduct(app.catalog, sender, locale);
          if (app.catalog && !product)
            throw new Error("Missing active template");
          const choices = senderAddresses(app, sender);
          const descriptor = {
            ...(choices && { senderAddresses: choices }),
            owner: scope(app),
            sender: {
              organization,
              project,
              application,
              environment,
              profile: sender,
            },
            key,
            version,
            locale,
            revision: product?.revision ?? "pilot-1",
            schedule,
            replyProfiles,
            maxCopiesPerList:
              product?.allowCopies && (!spec || spec.copies)
                ? maxCopiesPerList
                : 0,
            placeholders: fields[key],
            variables: variableSchema(key, version),
          };
          if (!product) return spec ? [] : [descriptor];
          return published
            .filter(
              (row) =>
                row.base === product.revision &&
                (!spec ||
                  spec.grants.includes(
                    grantId(app, row.base, locale, row.id, row.active) ?? "",
                  )),
            )
            .map((row) => ({
              ...descriptor,
              content: { id: row.id, version: row.active },
            }));
        }),
    ),
  };
}
