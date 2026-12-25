import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function testDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(
    readFileSync(new URL("./drizzle/0000_forma.sql", import.meta.url), "utf8"),
  );
  const db = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return {
        bind(...params) {
          return {
            first: () => stmt.get(...params),
            all: () => ({ results: stmt.all(...params) }),
            run: () => ({ meta: stmt.run(...params) }),
          };
        },
      };
    },
    batch: (list) => list.map((x) => x.run()),
  };
  return db;
}
