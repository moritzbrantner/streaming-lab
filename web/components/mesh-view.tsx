"use client";

import type { ThreeSceneRenderer } from "@moritzbrantner/three-d-renderer";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import { useShowcaseTheme } from "@moritzbrantner/ui/shell";
import { type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { type Vector3, lookAtOrigin, orbit, perspective } from "../lib/camera";
import type { MeshGeometry } from "../lib/object-asset";

export type MeshPart = {
  /** Identifies the exact geometry, for example its hash. */
  id: string;
  geometry: MeshGeometry;
  tone?: "primary" | "muted";
};

const colors = {
  dark: { primary: "#a78bfa", muted: "#64748b", edge: "#f5f3ff" },
  light: { primary: "#7c3aed", muted: "#94a3b8", edge: "#1e1b4b" },
} as const;
const identity = { translation: [0, 0, 0] as [number, number, number] };
const distance = 4.2;

/** Gives every triangle its own vertices, so that the lit result shows the facets. */
function facets(geometry: MeshGeometry): MeshGeometry {
  return {
    positions: geometry.indices.map((index) => geometry.positions[index]),
    indices: geometry.indices.map((_, index) => index),
  };
}

/** Draws complete meshes with the renderer from 3D Lab. Drag to turn, unless `from` fixes the camera. */
export function MeshView(props: {
  label: string;
  parts: readonly MeshPart[];
  from?: Vector3;
  empty: string;
  children?: ReactNode;
}) {
  const { parts, from } = props;
  const theme = useShowcaseTheme();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [renderer, setRenderer] = useState<ThreeSceneRenderer>();
  const [failure, setFailure] = useState<string>();
  const turnable = !from && !failure && parts.length > 0;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [angle, setAngle] = useState({ yaw: 0.72, pitch: 0.42 });
  const [drawn, setDrawn] = useState(0);

  const meshes = useMemo(
    () => parts.map((part) => ({ ...part, geometry: facets(part.geometry) })),
    [parts],
  );

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let live = true;
    let created: ThreeSceneRenderer | undefined;
    import("@moritzbrantner/three-d-renderer")
      .then(
        ({ createThreeSceneRenderer }) => {
          if (!live) return;
          // Asked first, because the renderer reports a missing WebGL only as an internal error.
          if (!document.createElement("canvas").getContext("webgl2")) {
            setFailure(
              "This view needs WebGL 2, which this browser does not offer or has switched off. Everything else on the page works without it.",
            );
            return;
          }
          created = createThreeSceneRenderer(element, { alpha: true, antialias: true });
          setRenderer(created);
        },
        () => live && setFailure("The 3D view did not load. Reload the page to try again."),
      )
      .catch(
        (cause: unknown) => live && setFailure(`The 3D view could not start. ${String(cause)}`),
      );
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => {
      live = false;
      observer.disconnect();
      created?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!renderer || size.width === 0 || size.height === 0) return;
    const palette = colors[theme];
    const aspect = size.width / size.height;
    // Wide enough for a mesh of radius 1.25 in either direction.
    const fov = 2 * Math.atan(Math.tan(0.33) / Math.min(1, aspect));
    renderer.setSize(size.width, size.height, devicePixelRatio);
    const work = renderer.render({
      camera: {
        viewMatrix: lookAtOrigin(from ?? orbit(angle.yaw, angle.pitch, distance)),
        projectionMatrix: perspective(fov, aspect, 0.1, 20),
      },
      nodes: meshes.flatMap(({ id, geometry, tone = "primary" }) => {
        const mesh = { kind: "mesh" as const, resourceKey: id, ...geometry };
        return [
          {
            id,
            geometry: mesh,
            color: palette[tone],
            transform: identity,
            doubleSided: true,
          },
          {
            id: `${id} edges`,
            geometry: mesh,
            color: palette.edge,
            transform: { ...identity, scale: [1.002, 1.002, 1.002] as [number, number, number] },
            wireframe: true,
            unlit: true as const,
            opacity: 0.35,
          },
        ];
      }),
    });
    setDrawn(work.liveObjectCount / 2);
  }, [renderer, meshes, size, theme, angle, from]);

  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { movementX, movementY } = event;
    setAngle(({ yaw, pitch }) => ({
      yaw: yaw - movementX * 0.01,
      pitch: Math.min(1.4, Math.max(-1.4, pitch + movementY * 0.01)),
    }));
  };

  // The camera goes the other way, so that the mesh turns as the button says.
  const turn = (by: number) => setAngle(({ yaw, pitch }) => ({ yaw: yaw - by, pitch }));

  return (
    <figure className="grid content-start gap-2">
      <div className="relative">
        <canvas
          ref={canvas}
          role="img"
          aria-label={props.label}
          data-drawn={drawn}
          className={`block h-72 w-full rounded-md bg-muted/40 ${from ? "" : "cursor-grab touch-pan-y active:cursor-grabbing"}`}
          onPointerDown={
            from ? undefined : (event) => event.currentTarget.setPointerCapture(event.pointerId)
          }
          onPointerMove={from ? undefined : drag}
        />
        {failure || !renderer || parts.length === 0 ? (
          <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted-foreground">
            {failure ?? (parts.length === 0 ? props.empty : "Starting the 3D view")}
          </p>
        ) : null}
      </div>
      {props.children ? (
        <figcaption className="text-sm tabular-nums">{props.children}</figcaption>
      ) : null}
      {turnable ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-10" onClick={() => turn(-0.4)}>
            Turn left
          </Button>
          <Button variant="outline" className="min-h-10" onClick={() => turn(0.4)}>
            Turn right
          </Button>
          <span className="text-xs text-muted-foreground">
            <span className="pointer-coarse:hidden">Or drag the mesh</span>
            <span className="hidden pointer-coarse:inline">Or swipe sideways on the mesh</span>
          </span>
        </div>
      ) : null}
    </figure>
  );
}
