import { labCatalog, showcaseMetadata, showcaseThemeScript } from "@moritzbrantner/ui/server";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { LabShell } from "../components/lab-shell";
import "./globals.css";

export const metadata: Metadata = showcaseMetadata(labCatalog, "streaming-lab");

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: showcaseThemeScript }} />
      </head>
      <body>
        <LabShell>{children}</LabShell>
      </body>
    </html>
  );
}
