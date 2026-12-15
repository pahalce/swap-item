// 15分ごとの定期探索を、ローカルのデータに対して今すぐ実行する。
import { withLocalBindings } from "./local/bindings.ts";
import { services } from "../src/composition.ts";

await withLocalBindings(({ DB }) => services(DB).findExchanges());
