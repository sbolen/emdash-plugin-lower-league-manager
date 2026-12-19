import type {
  LegacyDataSource,
  LegacySourceReader,
  MigrationDataset,
  MigrationSourceRecord,
} from "./types";

export type CsvChunk = string | Uint8Array;
export type CsvInput =
  | string
  | Uint8Array
  | Iterable<CsvChunk>
  | AsyncIterable<CsvChunk>
  | ReadableStream<Uint8Array>;

export type CsvInputFactory = CsvInput | (() => CsvInput | Promise<CsvInput>);

export type CsvSourceInputs = Partial<
  Record<MigrationDataset, CsvInputFactory>
>;

interface CsvRow {
  cells: string[];
  line: number;
}

function isReadableStream(value: unknown): value is ReadableStream<Uint8Array> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ReadableStream<Uint8Array>).getReader === "function"
  );
}

async function* decodeChunks(input: CsvInput): AsyncGenerator<string> {
  if (typeof input === "string") {
    yield input;
    return;
  }
  if (input instanceof Uint8Array) {
    yield new TextDecoder().decode(input);
    return;
  }

  const decoder = new TextDecoder();
  let sawString = false;

  const emit = async function* (
    chunks: AsyncIterable<CsvChunk> | Iterable<CsvChunk>,
  ): AsyncGenerator<string> {
    for await (const chunk of chunks) {
      if (typeof chunk === "string") {
        if (!sawString) {
          const pending = decoder.decode();
          if (pending) {
            yield pending;
          }
          sawString = true;
        }
        yield chunk;
      } else if (sawString) {
        yield decoder.decode(chunk);
      } else {
        yield decoder.decode(chunk, { stream: true });
      }
    }
  };

  if (isReadableStream(input)) {
    const reader = input.getReader();
    const chunks = (async function* () {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) return;
          if (value) yield value;
        }
      } finally {
        reader.releaseLock();
      }
    })();
    yield* emit(chunks);
  } else {
    yield* emit(input);
  }

  if (!sawString) {
    const tail = decoder.decode();
    if (tail) {
      yield tail;
    }
  }
}

async function* parseCsvRows(input: CsvInput): AsyncGenerator<CsvRow> {
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  let pendingQuote = false;
  let fieldStart = true;
  let fieldWasQuoted = false;
  let recordStarted = false;
  let line = 1;
  let recordLine = 1;
  let skipLineFeed = false;

  const finishField = () => {
    record.push(field);
    field = "";
    fieldStart = true;
    fieldWasQuoted = false;
  };

  for await (const chunk of decodeChunks(input)) {
    let index = 0;
    while (index < chunk.length) {
      const char = chunk[index]!;

      if (skipLineFeed) {
        skipLineFeed = false;
        if (char === "\n") {
          index += 1;
          continue;
        }
      }

      if (inQuotes) {
        if (pendingQuote) {
          pendingQuote = false;
          if (char === '"') {
            field += '"';
            index += 1;
            continue;
          }
          inQuotes = false;
          // Process the current character outside the quoted section.
          continue;
        }
        if (char === '"') {
          pendingQuote = true;
          index += 1;
          continue;
        }
        if (char === "\n") {
          line += 1;
        }
        field += char;
        index += 1;
        continue;
      }

      if (char === '"' && fieldStart) {
        inQuotes = true;
        fieldStart = false;
        fieldWasQuoted = true;
        recordStarted = true;
        index += 1;
        continue;
      }

      if (char === ",") {
        finishField();
        recordStarted = true;
        index += 1;
        continue;
      }

      if (char === "\r" || char === "\n") {
        const hadRecord = recordStarted || fieldWasQuoted || field.length > 0;
        if (hadRecord) {
          finishField();
          yield { cells: record, line: recordLine };
          record = [];
          recordStarted = false;
        }
        line += 1;
        recordLine = line;
        if (char === "\r") {
          skipLineFeed = true;
        }
        index += 1;
        continue;
      }

      field += char;
      fieldStart = false;
      recordStarted = true;
      index += 1;
    }
  }

  if (pendingQuote) {
    pendingQuote = false;
    inQuotes = false;
  }
  if (inQuotes) {
    throw new Error(
      `Unterminated quoted field in CSV near line ${recordLine}.`,
    );
  }
  if (recordStarted || fieldWasQuoted || field.length > 0) {
    finishField();
    yield { cells: record, line: recordLine };
  }
}

function normalizeHeaders(cells: string[]): string[] {
  return cells.map((cell, index) => {
    const withoutBom = index === 0 ? cell.replace(/^\uFEFF/, "") : cell;
    return withoutBom.trim().toLowerCase();
  });
}

/**
 * Open a CSV input and read its header row without buffering the rest of the
 * file. The returned `records` iterable streams the remaining rows as objects
 * keyed by normalized (trimmed, lowercase) headers.
 */
export async function openCsvSource(
  input: CsvInput,
): Promise<LegacySourceReader> {
  const rows = parseCsvRows(input);
  const first = await rows.next();
  if (first.done) {
    throw new Error("CSV input is empty; expected a header row.");
  }
  const headers = normalizeHeaders(first.value.cells);
  if (headers.some((header) => header === "")) {
    throw new Error("CSV header contains an empty column name.");
  }
  const duplicates = headers.filter(
    (header, index) => headers.indexOf(header) !== index,
  );
  if (duplicates.length > 0) {
    throw new Error(
      `CSV header contains duplicate column name "${duplicates[0]}".`,
    );
  }

  async function* records(): AsyncGenerator<MigrationSourceRecord> {
    let rowNumber = 0;
    for await (const row of rows) {
      rowNumber += 1;
      if (row.cells.length !== headers.length) {
        yield {
          values: {},
          rowNumber,
          error: `Row ${rowNumber} (line ${row.line}) has ${row.cells.length} columns; expected ${headers.length}.`,
        };
        continue;
      }
      const values: Record<string, unknown> = {};
      for (let index = 0; index < headers.length; index += 1) {
        values[headers[index]!] = row.cells[index] ?? "";
      }
      yield { values, rowNumber };
    }
  }

  return { headers, records: records() };
}

/**
 * Adapt one or more CSV inputs to the migration source interface. Each input
 * may be a string, a byte chunk, an iterable/async iterable of chunks, or a
 * Web ReadableStream. Pass a factory function when the input is one-shot.
 */
export function createCsvSource(inputs: CsvSourceInputs): LegacyDataSource {
  return {
    async open(dataset) {
      const entry = inputs[dataset];
      if (entry === undefined) {
        return null;
      }
      const input = typeof entry === "function" ? await entry() : entry;
      return openCsvSource(input);
    },
  };
}
