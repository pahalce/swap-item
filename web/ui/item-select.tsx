import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
} from "@ui-sdk/react/select";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Item } from "../contract.ts";
import { cancelCloseUnless, ignoreUnless, useNoDoubleTap } from "./double-tap.ts";
import { CheckIcon } from "./icons.tsx";
import { nameOf } from "./item.ts";
import { Thumbnail } from "./picture.tsx";

function Note({ text }: { text: string | null }) {
  return text ? <small className="block text-label font-normal text-sub">{text}</small> : null;
}

export function ItemSelect<T extends Item>({
  items,
  selected,
  label,
  className,
  onChange,
  noteOn,
  children,
}: {
  items: ReadonlyArray<T>;
  selected: T;
  label: string;
  className: string;
  onChange: (id: string) => void;
  noteOn?: (item: T) => string | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const meantForThisSelect = useNoDoubleTap(open);
  const content = useRef<HTMLDivElement>(null);
  const focusContentAfterPress = () => setTimeout(() => content.current?.focus());
  return (
    <Select
      open={open}
      onOpenChange={(next, details) => {
        if (cancelCloseUnless(meantForThisSelect, next, details)) {
          focusContentAfterPress();
        } else {
          setOpen(next);
        }
      }}
      value={selected.id}
      onValueChange={(id) => id && id !== selected.id && onChange(id)}
      items={items.map((item) => ({ value: item.id, label: nameOf(item) }))}
      presentation="auto"
    >
      <SelectTrigger aria-label={`${label} ${nameOf(selected)}`} className={className}>
        {children}
      </SelectTrigger>
      <SelectContent
        ref={content}
        onClickCapture={ignoreUnless(meantForThisSelect)}
        className="grid max-h-[min(var(--available-height),60dvh)] max-w-[min(92vw,380px)] min-w-(--anchor-width) gap-2 overflow-y-auto rounded-tile border border-line bg-card p-6 text-ink shadow-float outline-none data-[presentation=popover]:origin-(--transform-origin) data-[presentation=popover]:transition-[opacity,scale] data-[presentation=popover]:duration-150 data-[presentation=popover]:data-ending-style:opacity-0 data-[presentation=popover]:data-starting-style:opacity-0 motion-safe:data-[presentation=popover]:data-ending-style:scale-97 motion-safe:data-[presentation=popover]:data-starting-style:scale-97 data-[presentation=sheet]:w-full data-[presentation=sheet]:max-w-none data-[presentation=sheet]:rounded-t-card data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:border-0 data-[presentation=sheet]:px-12 data-[presentation=sheet]:pt-14 data-[presentation=sheet]:pb-[calc(16px+env(safe-area-inset-bottom,0px))]"
      >
        <SelectLabel className="px-6 py-4 font-display text-label font-bold text-sub">
          {label}を選ぶ
        </SelectLabel>
        {items.map((item) => (
          <SelectItem
            key={item.id}
            value={item.id}
            className="flex min-h-50 cursor-pointer items-center gap-12 rounded-small py-5 pr-12 pl-6 font-display font-bold data-highlighted:bg-hush data-highlighted:outline-none"
          >
            <span className="size-42 flex-none overflow-hidden rounded-small bg-well">
              <Thumbnail item={item} />
            </span>
            <span className="min-w-0">
              <span className="name-lines-2">{nameOf(item)}</span>
              <Note text={noteOn?.(item) ?? null} />
            </span>
            <SelectItemIndicator className="ml-auto text-[1.25rem]">
              <CheckIcon />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
