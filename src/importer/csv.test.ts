import { describe, expect, it } from "vitest";
import { createCsvSource, openCsvSource } from "./csv";

async function collectRecords(
  input: Parameters<typeof openCsvSource>[0],
): Promise<{
  headers: readonly string[];
  records: Array<Record<string, unknown>>;
}> {
  const source = await openCsvSource(input);
  const records: Array<Record<string, unknown>> = [];
  for await (const record of source.records) {
    records.push(record.values);
  }
  return { headers: source.headers ?? [], records };
}

describe("streaming CSV source", () => {
  it("parses BOM, quoted commas, newlines, escaped quotes, and CRLF across chunks", async () => {
    const text =
      '\uFEFFID,Name,Notes\r\n1,"Ada, Lovelace","First ""line""\r\nSecond line"\r\n2,Grace,"plain"\r\n';
    const chunks = [
      text.slice(0, 3),
      text.slice(3, 17),
      text.slice(17, 31),
      text.slice(31),
    ];
    const source = await openCsvSource(chunks);
    expect(source.headers).toEqual(["id", "name", "notes"]);
    const records = [];
    for await (const record of source.records) {
      records.push(record);
    }
    expect(records).toEqual([
      {
        rowNumber: 1,
        values: {
          id: "1",
          name: "Ada, Lovelace",
          notes: 'First "line"\r\nSecond line',
        },
      },
      {
        rowNumber: 2,
        values: { id: "2", name: "Grace", notes: "plain" },
      },
    ]);
  });

  it("parses a Web ReadableStream of bytes", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("id,name\r\n1,Riverside"));
        controller.enqueue(encoder.encode(" Athletic\r\n"));
        controller.close();
      },
    });
    const { records } = await collectRecords(stream);
    expect(records).toEqual([{ id: "1", name: "Riverside Athletic" }]);
  });

  it("reports rows with the wrong column count without aborting the stream", async () => {
    const source = await openCsvSource("id,name\n1,Good\n2\n3,Also good\n");
    const records = [];
    for await (const record of source.records) {
      records.push(record);
    }
    expect(records[0]).toEqual({
      rowNumber: 1,
      values: { id: "1", name: "Good" },
    });
    expect(records[1]).toMatchObject({
      rowNumber: 2,
      error: expect.stringContaining("has 1 columns; expected 2"),
    });
    expect(records[2]).toEqual({
      rowNumber: 3,
      values: { id: "3", name: "Also good" },
    });
  });

  it("rejects empty files, empty headers, duplicate headers, and unclosed quotes", async () => {
    await expect(openCsvSource("")).rejects.toThrow("empty");
    await expect(openCsvSource("id,,name\n1,2,3\n")).rejects.toThrow(
      "empty column name",
    );
    await expect(openCsvSource("id,name,ID\n1,2,3\n")).rejects.toThrow(
      "duplicate column name",
    );
    const source = await openCsvSource('id,name\n1,"unterminated\n');
    await expect(
      (async () => {
        for await (const record of source.records) {
          void record;
        }
      })(),
    ).rejects.toThrow("Unterminated quoted field");
  });

  it("only exposes datasets provided to createCsvSource", async () => {
    const source = createCsvSource({
      venues: "id,name,slug\n1,Riverside Park,riverside-park\n",
    });
    expect(await source.open("venues")).not.toBeNull();
    expect(await source.open("teams")).toBeNull();
  });
});
