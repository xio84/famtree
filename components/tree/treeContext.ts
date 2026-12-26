import { createContext } from "react"

/**
 * Lets a PersonNode rendered deep inside React Flow ask the tree to jump to
 * another person (used by the badges for links that aren't drawn as lines).
 */
export const FocusPersonContext = createContext<(memberId: string) => void>(() => {})
