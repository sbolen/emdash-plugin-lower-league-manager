function sortTableByButton(
  table: HTMLTableElement,
  button: HTMLButtonElement,
): void {
  const tbody = table.tBodies[0];
  if (!tbody) {
    return;
  }
  const headerCell = button.closest("th");
  if (!headerCell) {
    return;
  }
  const columnIndex = headerCell.cellIndex;
  const sortKey = button.dataset.sortKey ?? "";
  const sortType = button.dataset.sortType === "number" ? "number" : "text";
  const nextDirection =
    headerCell.getAttribute("aria-sort") === "ascending"
      ? "descending"
      : "ascending";

  for (const cell of table.querySelectorAll<HTMLTableCellElement>("thead th")) {
    cell.setAttribute("aria-sort", "none");
  }
  headerCell.setAttribute("aria-sort", nextDirection);

  const rows = Array.from(tbody.rows).map((row, index) => {
    if (!row.dataset.sortIndex) {
      row.dataset.sortIndex = String(index);
    }
    return row;
  });

  rows.sort((left, right) => {
    const leftCell = left.cells[columnIndex];
    const rightCell = right.cells[columnIndex];
    const leftRaw =
      leftCell?.dataset.sortValue ?? leftCell?.textContent?.trim() ?? "";
    const rightRaw =
      rightCell?.dataset.sortValue ?? rightCell?.textContent?.trim() ?? "";

    let comparison = 0;
    if (sortType === "number") {
      const leftNumber = Number.parseFloat(leftRaw);
      const rightNumber = Number.parseFloat(rightRaw);
      comparison =
        (Number.isNaN(leftNumber) ? 0 : leftNumber) -
        (Number.isNaN(rightNumber) ? 0 : rightNumber);
    } else {
      comparison = leftRaw.localeCompare(rightRaw, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    }
    if (comparison === 0) {
      return Number(left.dataset.sortIndex) - Number(right.dataset.sortIndex);
    }
    return nextDirection === "ascending" ? comparison : -comparison;
  });

  for (const row of rows) {
    row.dataset.sortKey = sortKey;
    tbody.appendChild(row);
  }
}

function initSortableTables(): void {
  for (const table of document.querySelectorAll<HTMLTableElement>(
    "table[data-sortable]",
  )) {
    for (const button of table.querySelectorAll<HTMLButtonElement>(
      "button[data-sort-key]",
    )) {
      button.addEventListener("click", () => sortTableByButton(table, button));
    }
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initSortableTables);
} else {
  initSortableTables();
}
