import type { ReportState } from "../../../src/adapters/inbound/web.ts";

// Counts of the viewer's items and proposals, from the periodic search.
// null until the first search has run.
export type MatchingReport = ReportState["report"];
