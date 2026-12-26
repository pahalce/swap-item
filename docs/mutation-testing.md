# mutation test

コードをわざと壊し、ドメインのユニットテストが気づくかを調べる。`domain.ts` を変えた時に `pnpm test:mutation` を手元で実行すると、`origin/main` から変えた部分だけを調べる。全体を調べる時は `pnpm exec mutator` を使う。

- 点数は目標にせず、CIでも実行しない。残った指摘を読み、守りたい振る舞いならテストを足す。
- `application.ts` とSQLは、D1を使う結合テストで守っているため対象にしない。結合テストまで含めると、`src/modules` 全体で10分以上かかる。
- 「到達していない」と出ても、結合テストが守っている場合がある。同じ確認をユニットテストに重ねない。
- どう書いても結果に差が出ない指摘だけを `pnpm exec mutator accept <id> --reason <理由>` で記録する。テストが足りないだけの指摘は記録しない。`<id>` は `--reporter json` で出る `.mutator/report/mutation.json` にある。

StrykerJSは、TypeScript 7.1で型検査の機能が動かず、型エラーになる変更まで指摘に混ざるため選ばなかった（2026年12月、10.2.0で確認）。`@mizchi/mutator` は若いツールなので、保守が止まったらStrykerJSへの移行を検討する。
