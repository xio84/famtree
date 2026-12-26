"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { api, type Snapshot } from "@/lib/api"
import { buildFlow } from "@/lib/family/flow"
import { FamilyGraph } from "@/lib/family/graph"
import type { MemberFormValues, RelationshipFormValues, RelativeKind } from "@/types"

const EMPTY: Snapshot = { tree: { id: "", name: "", selfMemberId: null }, members: [], relationships: [] }

/** Loads one tree and exposes its people, links, layout and edit actions. */
export function useTree(treeId: string) {
  const [snap, setSnap] = useState<Snapshot>(EMPTY)
  // Loading until the snapshot on hand is this tree's.
  const isLoading = !!treeId && snap.tree.id !== treeId

  const reload = useCallback(async () => {
    if (!treeId) return
    setSnap(await api.members.list(treeId))
  }, [treeId])

  useEffect(() => {
    if (!treeId) return
    let live = true
    api.members.list(treeId).then((s) => live && setSnap(s))
    return () => {
      live = false
    }
  }, [treeId])

  const current = isLoading ? EMPTY : snap
  const { members, relationships } = current
  const selfId = current.tree.selfMemberId

  const graph = useMemo(() => new FamilyGraph(members, relationships), [members, relationships])
  const { nodes, edges } = useMemo(
    () => buildFlow(members, relationships, selfId),
    [members, relationships, selfId]
  )

  const addMember = useCallback(
    async (values: MemberFormValues, relateTo?: { personId: string; as: RelativeKind }) => {
      const member = await api.members.create(treeId, values, relateTo)
      if (relateTo) await reload()
      else setSnap((s) => ({ ...s, members: [...s.members, member] }))
      return member
    },
    [treeId, reload]
  )

  const updateMember = useCallback(async (id: string, values: Partial<MemberFormValues>) => {
    const member = await api.members.update(id, values)
    setSnap((s) => ({ ...s, members: s.members.map((m) => (m.id === id ? member : m)) }))
    return member
  }, [])

  const removeMember = useCallback(
    async (id: string) => {
      await api.members.delete(id)
      await reload()
    },
    [reload]
  )

  /** Makes `otherId` the `kind` of `personId`. Returns notes on what changed. */
  const relate = useCallback(async (personId: string, kind: RelativeKind, otherId: string) => {
    const { notes, ...next } = await api.members.relate(personId, kind, otherId)
    setSnap(next)
    return notes
  }, [])

  const unrelate = useCallback(async (personId: string, otherId: string) => {
    setSnap(await api.members.unrelate(personId, otherId))
  }, [])

  const addRelationship = useCallback(async (data: RelationshipFormValues) => {
    const rel = await api.relationships.create(data)
    setSnap((s) => ({ ...s, relationships: [...s.relationships, rel] }))
  }, [])

  const setSelf = useCallback(
    async (memberId: string | null) => {
      setSnap((s) => ({ ...s, tree: { ...s.tree, selfMemberId: memberId } }))
      await api.trees.setSelf(treeId, memberId)
    },
    [treeId]
  )

  return {
    nodes,
    edges,
    graph,
    members,
    relationships,
    selfId,
    isLoading,
    addMember,
    updateMember,
    removeMember,
    relate,
    unrelate,
    addRelationship,
    setSelf,
  }
}
