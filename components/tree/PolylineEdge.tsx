"use client"

import { BaseEdge, type Edge, type EdgeProps } from "@xyflow/react"
import type { PolylineEdgeData } from "@/lib/family/flow"

/**
 * Draws a line exactly through the points the layout computed, so what the
 * layout checked for crossings is what appears on screen.
 */
export function PolylineEdge({ id, data, style }: EdgeProps<Edge<PolylineEdgeData>>) {
  const pts = data?.points ?? []
  if (pts.length < 2) return null
  const path = pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ")
  return <BaseEdge id={id} path={path} style={style} />
}
