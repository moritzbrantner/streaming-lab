import type { Metadata } from "next";
import Link from "next/link";

import { ChunkingExperiment } from "../components/experiments";
import { OldAnchorRedirect } from "../components/old-anchor-redirect";
import { Resettable } from "../components/resettable";
import { benchmarksPage, experimentPath, homeExperiment, topics } from "../lib/catalog";

export const metadata: Metadata = {
  // Next.js does not apply the layout's title template to the home page.
  title: { absolute: `${homeExperiment.title} · Streaming Lab` },
  description: homeExperiment.summary,
};

const itemClass =
  "-mx-2 block rounded-md px-2 py-1.5 text-sm hover:bg-muted [&>span]:block [&>span]:text-muted-foreground";

export default function HomePage() {
  return (
    <>
      <OldAnchorRedirect />
      <p className="max-w-3xl leading-7">
        Streaming means sending something large in pieces, so that the receiver can start before
        everything has arrived. This lab lets you change one setting at a time and see what helps,
        and what goes wrong when the sender is faster than the receiver.
      </p>
      <Resettable>
        <ChunkingExperiment />
      </Resettable>
      <section aria-labelledby="pages" className="grid gap-4 border-t pt-6">
        <h2 id="pages" className="text-lg font-semibold">
          What each page covers
        </h2>
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
          {topics.map((topic) => (
            <section key={topic.name} aria-label={topic.name} className="grid content-start gap-1">
              <h3 className="font-medium">{topic.name}</h3>
              <ul>
                {topic.experiments
                  .filter((experiment) => experiment !== homeExperiment)
                  .map((experiment) => (
                    <li key={experiment.id}>
                      <Link href={experimentPath(experiment.id)} className={itemClass}>
                        {experiment.label} <span>{experiment.summary}</span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
        <Link href={benchmarksPage.path} className={itemClass}>
          {benchmarksPage.label} <span>{benchmarksPage.summary}</span>
        </Link>
      </section>
    </>
  );
}
