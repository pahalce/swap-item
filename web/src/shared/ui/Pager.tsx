import {
  Pagination,
  PaginationItem,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@ui-sdk/react/pagination";
import { Icon } from "./Icon.tsx";
import styles from "./Pager.module.css";

// Previous and next links around the current page number, for lists whose length is
// not known. The links are real anchors, so they open in a new tab; a plain click is
// handed to `onPage` instead of reloading the document.
export function Pager({
  label,
  page,
  pageCount,
  hrefOf,
  onPage,
}: {
  label: string;
  page: number;
  pageCount: number;
  hrefOf: (page: number) => string;
  onPage: (page: number) => void;
}) {
  return (
    <Pagination
      aria-label={label}
      className={styles.pager}
      page={page}
      pageCount={pageCount}
      getHref={hrefOf}
      onPageChange={(next, details) => {
        details.cancel();
        onPage(next);
      }}
    >
      <PaginationList className={styles.list}>
        <PaginationItem>
          <PaginationPrevious className={styles.step}>
            <Icon name="chevronLeft" size={18} />
            前のページ
          </PaginationPrevious>
        </PaginationItem>
        <PaginationItem className={styles.current} aria-current="page">
          {page}ページ
        </PaginationItem>
        <PaginationItem>
          <PaginationNext className={styles.step}>
            次のページ
            <Icon name="chevronRight" size={18} />
          </PaginationNext>
        </PaginationItem>
      </PaginationList>
    </Pagination>
  );
}
