export function Tags({
  tags,
  className = "",
}: {
  tags: ReadonlyArray<string>;
  className?: string;
}) {
  return tags.length ? (
    <ul aria-label="タグ" className={`flex flex-wrap gap-6 ${className}`}>
      {tags.map((tag) => (
        <li
          key={tag}
          className="max-w-full rounded-chip bg-hush px-10 py-3 text-label text-sub wrap-anywhere"
        >
          {tag}
        </li>
      ))}
    </ul>
  ) : null;
}
