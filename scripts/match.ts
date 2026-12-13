import { withLocalDatabase } from "./local-db.ts";
import { services } from "../src/composition.ts";

await withLocalDatabase((db) => services(db).findExchanges());
