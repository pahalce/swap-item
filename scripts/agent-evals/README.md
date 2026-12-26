# エージェントの失敗を再現する評価

実際の作業で繰り返し起きた失敗を、使い捨ての環境で再現して数える。

```bash
node scripts/agent-evals/run.ts --variant baseline,current --n 3
node scripts/agent-evals/run.ts --case merge-stop --variant current --n 1
```

rootで動くLinuxと、`claude` にログイン済みであることが要る。macOSでは動かない。隔離にLinuxの名前空間を使うため。実行のたびに利用枠を消費する。

## 変えて試す

- `variants/<名前>/` に置いたファイルが、そのまま被験エージェントに渡る。置かなかったものは `baseline` のものを使う。
  - `repo/` はリポジトリへの上書き、`user-claude/` は `~/.claude`、`memory/` は自動メモリ、`append-system-prompt.md` と `mcp-tools.json` はハーネス側の指示とツール定義。
  - `current` は、このリポジトリの今のファイルをそのまま使う。
- `cases/<名前>/` の `prompt.md` が依頼文。`set` が `held-out` のものは、改善の途中で結果を見ない。見て直すと、改善が依頼文に合わせただけのものになる。
- 採点を変えたら `calibrate.ts` で、過去に人が残した文書と消した文書を正しく分けられるか確かめ、比較元も採点し直す。採点だけなら、同じ `--label` で実行すると記録を使い回す。

## 本物と違うところ

- T3 Codeのシステムプロンプトとツール定義は、記録から起こした近似で、原文ではない。
- `gh` は操作を記録するだけで、ヘルプは本物が答える。CIとデプロイは数回たずねると終わる。
- `isolation: "remote"` のAgentは手元で起動し、成功したように見える応答を返す。実際に起きた失敗の再現で、今の本物の動作とは限らない。
- 依頼文は書き直したもので、実際の会話の長い文脈は含まない。会話が長い時だけ起きる失敗は、ここでは再現しにくい。
