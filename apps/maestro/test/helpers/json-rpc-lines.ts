// The one reader both epic doorbell test files use for the channel server's stdout (296).
//
// It checks EVERY line, whatever its kind: Claude Code rejects a message without `"jsonrpc": "2.0"` and
// drops it, so a test that only picks events out by method name passes on a server that never wakes
// anyone. Violations are collected rather than thrown, because a throw inside a stream handler is not
// tied to the test that caused it: call `expectOnlyJsonRpc()` in `afterEach`.

import { expect } from "vitest";
import type { Readable } from "node:stream";

export interface Message {
  jsonrpc?: string;
  id?: number;
  method?: string;
  result?: any;
  error?: { code: number; message: string };
  params?: any;
}

const invalid: string[] = [];

/** Parses newline-delimited JSON-RPC from `stdout` into the returned array, which grows as lines arrive. */
export function readJsonRpc(stdout: Readable): Message[] {
  const out: Message[] = [];
  let buf = "";
  stdout.setEncoding("utf8");
  stdout.on("data", (chunk: string) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      let message: Message | null = null;
      try {
        message = JSON.parse(line);
      } catch {
        // not JSON at all: recorded below
      }
      if (message?.jsonrpc !== "2.0") invalid.push(line);
      if (message) out.push(message);
    }
  });
  return out;
}

/** Fails when any line read since the last call was not a JSON-RPC 2.0 message. */
export function expectOnlyJsonRpc(): void {
  expect(invalid.splice(0), 'server lines without "jsonrpc": "2.0"').toEqual([]);
}
