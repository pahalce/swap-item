export const clausesOf = (text: string) => text.split(/(?<=[。、])/u);

export function Clauses({ of }: { of: string | ReadonlyArray<string> }) {
  const clauses = typeof of === "string" ? clausesOf(of) : of;
  return clauses.map((clause) => (
    <span key={clause} className="inline-block">
      {clause}
    </span>
  ));
}
