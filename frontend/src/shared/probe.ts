/** One plotted observation. Already bucketed by the server for wide ranges. */
export interface ProbePoint {
  /** RFC3339 timestamp of the sample (or of the bucket's start). */
  at: string
  /** Nodes that were tested. Untestable ones are excluded — see `skipped`. */
  total: number
  /** Nodes that answered. availability = reachable / total. */
  reachable: number
  /**
   * Mean latency over the REACHABLE nodes only. A node that timed out has no
   * latency, and folding its timeout in would make a partly-dead subscription
   * read as a slow one — two different problems with two different fixes.
   */
  avg_ms: number
  min_ms: number
  max_ms: number
  skipped?: number
  /** Individual node observations retain their origin; aggregates omit it. */
  source?: string
}
