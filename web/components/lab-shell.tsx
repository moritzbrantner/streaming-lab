"use client";

import { PageContent, PageShell, ShowcaseShell, labCatalog } from "@moritzbrantner/ui/shell";
import { usePathname } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";

import { benchmarksPage, experimentPath, pages, topics } from "../lib/catalog";

/** Links to the pages before and after this one. */
function PageSteps({ pathname }: { pathname: string }) {
  const index = pages.findIndex(({ path }) => path === pathname);
  if (index < 0) return null;
  const link = (word: string, page: (typeof pages)[number] | undefined) =>
    page ? (
      <Link
        href={page.path}
        className="flex min-h-10 flex-wrap items-center gap-x-1.5 text-sm underline-offset-4 hover:underline"
      >
        <span className="text-muted-foreground">{word}</span> {page.label}
      </Link>
    ) : (
      <span />
    );
  return (
    <nav
      aria-label="Previous and next page"
      className="flex items-center justify-between gap-6 border-t pt-2"
    >
      {link("Previous:", pages[index - 1])}
      {link("Next:", pages[index + 1])}
    </nav>
  );
}

export function LabShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const current = topics.find((topic) =>
    topic.experiments.some(({ id }) => experimentPath(id) === pathname),
  );
  return (
    <ShowcaseShell
      projects={labCatalog}
      currentId="streaming-lab"
      homeHref="/"
      linkComponent={Link}
      familyLabel="Labs"
      nav={[
        ...topics.map((topic) => ({
          label: topic.name,
          href: experimentPath(topic.experiments[0].id),
          active: topic === current,
        })),
        {
          label: benchmarksPage.label,
          href: benchmarksPage.path,
          active: pathname === benchmarksPage.path,
        },
      ]}
      builtWith={[
        {
          label: "ui",
          href: "https://github.com/moritzbrantner/ui",
          description: "Components, theme and this page frame.",
        },
        {
          label: "charts",
          href: "https://github.com/moritzbrantner/charts",
          description: "The charts of the benchmarks.",
        },
        {
          label: "tables",
          href: "https://github.com/moritzbrantner/tables",
          description: "The table of all counts.",
        },
        {
          label: "three-d-renderer",
          href: "https://github.com/moritzbrantner/3d-lab",
          description: "Draws the streamed meshes. Part of 3D Lab.",
        },
      ]}
    >
      <PageShell background="none" maxWidth="wide">
        <PageContent>
          {current ? (
            <nav aria-label={current.name} className="flex flex-wrap gap-x-5 gap-y-1 border-b">
              {current.experiments.map((experiment) => {
                const path = experimentPath(experiment.id);
                return (
                  <Link
                    key={experiment.id}
                    href={path}
                    aria-current={path === pathname ? "page" : undefined}
                    className="-mb-px flex min-h-10 items-center border-b-2 border-transparent text-sm text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground"
                  >
                    {experiment.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
          {children}
          <PageSteps pathname={pathname} />
        </PageContent>
      </PageShell>
    </ShowcaseShell>
  );
}
