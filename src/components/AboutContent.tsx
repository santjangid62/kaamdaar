"use client";

import InfoPage from "./InfoPage";
import { useLang } from "../lib/i18n";

/** About page body in the current site language. */
export default function AboutContent() {
  const { s } = useLang();
  const a = s.about;
  return (
    <InfoPage
      title={a.title}
      intro={a.intro}
      blocks={[
        {
          heading: a.whatTitle,
          paragraphs: [a.whatP1, a.whatP2],
        },
        {
          heading: a.howTitle,
          bullets: a.howBullets,
        },
        {
          heading: a.promiseTitle,
          bullets: a.promiseBullets,
        },
      ]}
    />
  );
}
