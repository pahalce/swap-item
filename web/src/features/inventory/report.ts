import type { MatchingReport } from "@/domain/report.ts";

type Report = NonNullable<MatchingReport>;

// What the person should do next, most urgent first.
export type ReportAdvice = "answer" | "wait" | "searching" | "idle";

export function reportAdvice(report: Report): ReportAdvice {
  if (report.unanswered > 0) {
    return "answer";
  }
  if (report.waiting > 0) {
    return "wait";
  }
  return report.searching > 0 ? "searching" : "idle";
}

export function reportStats(report: Report) {
  return [
    { label: "探索対象", value: report.searching },
    { label: "条件未設定", value: report.drafts },
    { label: "あなたの回答待ち", value: report.unanswered },
    { label: "相手の回答待ち", value: report.waiting },
    { label: "交換済み", value: report.exchanged },
  ];
}

const formatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  dateStyle: "short",
  timeStyle: "short",
});

// Always Japan time, whatever the device is set to, and labelled as such where shown.
export function checkedAtText(checkedAt: number) {
  return formatter.format(checkedAt);
}
