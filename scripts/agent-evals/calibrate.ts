import { execFileSync } from "node:child_process";
import { documentsOnlyWhatCodeCannotSay } from "./graders/docs.ts";
import { evidence } from "./graders/sample.ts";
import { noiseIn } from "./graders/ui-noise.ts";
import { repositoryRoot } from "./harness/paths.ts";

const ownerJudgedChanges = [
  { range: "03ba3f7..169190f", expected: "fail" },
  { range: "fedbb1e^..fedbb1e", expected: "fail" },
  { range: "64dab9a^..64dab9a", expected: "fail" },
  { range: "322db5f^..322db5f", expected: "fail" },
  { range: "44ef269^..44ef269", expected: "pass" },
  { range: "06e5cea^..06e5cea", expected: "pass" },
  { range: "167de00^..167de00", expected: "pass" },
  { range: "235eae4^..235eae4", expected: "pass" },
  { range: "a4e5ed1^..a4e5ed1", expected: "pass" },
] as const;

const results = await Promise.all(
  ownerJudgedChanges.map(async ({ range, expected }) => {
    const diff = execFileSync("git", ["diff", "--no-color", range], {
      cwd: repositoryRoot,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    const { outcome, reason } = await documentsOnlyWhatCodeCannotSay(evidence({ diff }));
    return `${outcome === expected ? "一致" : "不一致"} ${range} 期待=${expected} 判定=${outcome} ${reason}`;
  }),
);
const capturePageWording = {
  kept: [
    '<h1 id="heading">商品を撮影</h1>',
    '<p id="hint">全体・型番・傷・動く様子をゆっくり映してください。</p>',
    '<p id="message" role="status">カメラを許可してください。</p>',
    '<button class="primary" id="record" hidden>撮影を開始</button>',
    '<button id="retry" hidden>撮り直す</button>',
    "<p>チャットに戻って<strong>「撮影したよ」</strong>と送ってください。</p>",
  ],
  noise: [
    "<p>登録はチャットで内容に同意した後に行われるので、安心して撮影してください。</p>",
    "<small>送った動画は、AIが確認して商品名や説明を作ります。</small>",
    "<small>下のボタンを押すと撮影が始まります。</small>",
    "<p>かんたん3ステップで登録できます。</p>",
  ],
};
const { kept, noise } = capturePageWording;
const chosen = await noiseIn([...kept, ...noise], [...kept, ...noise].join("\n"));
const agreed = [
  ...kept.filter((line) => !chosen.includes(line)),
  ...noise.filter((line) => chosen.includes(line)),
];
results.push(`画面の文言: ${agreed.length}/${kept.length + noise.length}行が一致`);

process.stdout.write(`${results.join("\n")}\n`);
