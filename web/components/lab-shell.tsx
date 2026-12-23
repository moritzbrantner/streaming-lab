"use client";

import { PageContent, PageShell, ShowcaseShell, labCatalog } from "@moritzbrantner/ui/shell";
import { usePathname } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";

import { experimentPath, topics } from "../lib/catalog";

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
        { label: "Benchmarks", href: "/benchmarks/", active: pathname === "/benchmarks/" },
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
        </PageContent>
      </PageShell>
    </ShowcaseShell>
  );
}
