import { Clauses } from "./clauses.tsx";
import { AlertIcon } from "./icons.tsx";

export function Problem({ text, className }: { text: string; className: string }) {
  return (
    <div role="alert" className={text ? className : "sr-only"}>
      {text ? (
        <p className="flex items-start gap-8 rounded-tile bg-hush-strong px-12 py-10 text-left text-body font-bold text-ink">
          <AlertIcon className="mt-2 text-[1.25rem]" />
          <span>
            <Clauses of={text} />
          </span>
        </p>
      ) : null}
    </div>
  );
}
