import { withLocalDatabase } from "./local-db.ts";
import { findExchanges } from "../src/matching.ts";

await withLocalDatabase(findExchanges);
