import type {
  MemberData,
  MemberFormValues,
  RelationshipData,
  RelationshipFormValues,
  RelativeKind,
} from "@/types"

export interface Snapshot {
  tree: { id: string; name: string; selfMemberId: string | null }
  members: MemberData[]
  relationships: RelationshipData[]
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const message =
      typeof body.error === "string"
        ? body.error
        : body.error
          ? JSON.stringify(body.error)
          : `Request failed: ${res.status}`
    throw new Error(message)
  }
  if (res.status === 204 || res.headers.get("content-length") === "0") {
    return undefined as T
  }
  return res.json() as Promise<T>
}

// Trees
export const api = {
  trees: {
    list: () => request<{ id: string; name: string }[]>("/api/trees"),
    create: (name: string) =>
      request("/api/trees", { method: "POST", body: JSON.stringify({ name }) }),
    delete: (id: string) => request(`/api/trees/${id}`, { method: "DELETE" }),
    setSelf: (id: string, selfMemberId: string | null) =>
      request(`/api/trees/${id}`, { method: "PATCH", body: JSON.stringify({ selfMemberId }) }),
  },
  members: {
    list: (treeId: string) => request<Snapshot>(`/api/members?treeId=${encodeURIComponent(treeId)}`),
    create: (
      treeId: string,
      data: MemberFormValues,
      relateTo?: { personId: string; as: RelativeKind }
    ) =>
      request<MemberData>("/api/members", {
        method: "POST",
        body: JSON.stringify({ treeId, ...data, relateTo }),
      }),
    update: (id: string, data: Partial<MemberFormValues>) =>
      request<MemberData>(`/api/members/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) => request(`/api/members/${id}`, { method: "DELETE" }),
    get: (id: string) => request(`/api/members/${id}`),
    /** Makes `otherId` this person's parent, child, spouse or sibling. */
    relate: (id: string, kind: RelativeKind, otherId: string) =>
      request<Snapshot & { notes: string[] }>(`/api/members/${id}/relatives`, {
        method: "POST",
        body: JSON.stringify({ kind, otherId }),
      }),
    unrelate: (id: string, otherId: string) =>
      request<Snapshot>(`/api/members/${id}/relatives?otherId=${encodeURIComponent(otherId)}`, {
        method: "DELETE",
      }),
  },
  relationships: {
    create: (data: RelationshipFormValues) =>
      request<RelationshipData>("/api/relationships", { method: "POST", body: JSON.stringify(data) }),
    delete: (id: string) =>
      request(`/api/relationships/${id}`, { method: "DELETE" }),
  },
  upload: {
    photo: async (file: File): Promise<string> => {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: form })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(
          typeof body.error === "string" ? body.error : `Upload failed: ${res.status}`
        )
      }
      const { url } = await res.json()
      return url
    },
  },
}
