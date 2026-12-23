"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { experimentPath, findExperiment, homeExperiment } from "../lib/catalog";

/** All experiments used to share the home page, so old links point to anchors on it. */
export function OldAnchorRedirect() {
  const router = useRouter();
  useEffect(() => {
    const target = findExperiment(location.hash.slice(1));
    if (target && target !== homeExperiment) router.replace(experimentPath(target.id));
  }, [router]);
  return null;
}
