import { capabilities, scope, type Caller } from "../access/registry.js";
import { activeProduct } from "../messages/catalog.js";
import { fields, type Locale } from "../messages/engine.js";
import { maxCopiesPerList, variableSchema } from "./openapi.js";

export function describeTemplates(caller: Caller) {
  const { app } = caller;
  const { organization, project, application, environment, templates } =
    capabilities(caller);
  return {
    templates: templates.flatMap(
      ({ sender, key, version, locales, schedule, replyProfiles }) =>
        locales.map((locale) => {
          const product =
            app.catalog && activeProduct(app.catalog, sender, locale as Locale);
          if (app.catalog && !product) throw Error("Missing active template");
          return {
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
            maxCopiesPerList: product?.allowCopies ? maxCopiesPerList : 0,
            placeholders: fields[key],
            variables: variableSchema(key, version),
          };
        }),
    ),
  };
}
