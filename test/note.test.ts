import { describe, expect, it } from "vitest";
import {
  InvalidNoteError,
  MAX_ASSET_ID,
  MAX_BLINDING,
  MAX_NOTE_VALUE,
  assertValidNote,
  commitment,
  deriveOwnerKey,
  hashDomain,
  isHash,
  nullifier,
  randomBlinding,
  randomSecret,
} from "../src/index.js";
import { ALICE_KEY, BOB_KEY, makeNote } from "./helpers.js";

describe("hashDomain", () => {
  it("is deterministic and returns 64 hex characters", () => {
    const a = hashDomain("test.domain", 1n, 2);
    expect(a).toBe(hashDomain("test.domain", 1n, 2));
    expect(isHash(a)).toBe(true);
  });

  it("separates domains", () => {
    expect(hashDomain("domain.a", 1n)).not.toBe(hashDomain("domain.b", 1n));
  });

  it("separates part types and framing", () => {
    expect(hashDomain("d", 1n)).not.toBe(hashDomain("d", 1));
    expect(hashDomain("d", 1n, 2n)).not.toBe(hashDomain("d", 12n));
  });

  it("rejects bad parts and domains", () => {
    expect(() => hashDomain("d", -1n)).toThrow(RangeError);
    expect(() => hashDomain("d", 1n << 256n)).toThrow(RangeError);
    expect(() => hashDomain("d", "not hex")).toThrow(RangeError);
    expect(() => hashDomain("d", 1.5)).toThrow(RangeError);
    expect(() => hashDomain("", 1n)).toThrow(RangeError);
  });

  it("random helpers produce valid values", () => {
    expect(isHash(randomSecret())).toBe(true);
    expect(randomBlinding() >= 0n).toBe(true);
    expect(randomSecret()).not.toBe(randomSecret());
  });
});

describe("commitment", () => {
  it("is deterministic", () => {
    const n = makeNote(10n);
    expect(commitment(n)).toBe(commitment({ ...n }));
  });

  it("changes with every field", () => {
    const n = makeNote(10n);
    const base = commitment(n);
    expect(commitment({ ...n, value: 11n })).not.toBe(base);
    expect(commitment({ ...n, assetId: 2n })).not.toBe(base);
    expect(commitment({ ...n, ownerKey: deriveOwnerKey(BOB_KEY) })).not.toBe(base);
    expect(commitment({ ...n, blinding: n.blinding + 1n })).not.toBe(base);
  });

  it("hides equal notes behind different blinding", () => {
    const a = { ...makeNote(10n), blinding: 1n };
    const b = { ...a, blinding: 2n };
    expect(commitment(a)).not.toBe(commitment(b));
  });

  it("rejects invalid notes", () => {
    const n = makeNote(10n);
    expect(() => commitment({ ...n, value: 0n })).toThrow(InvalidNoteError);
    expect(() => commitment({ ...n, value: -5n })).toThrow(InvalidNoteError);
    expect(() => commitment({ ...n, value: 1n << 64n })).toThrow(InvalidNoteError);
    expect(() => commitment({ ...n, assetId: -1n })).toThrow(InvalidNoteError);
    expect(() => commitment({ ...n, ownerKey: "zz" })).toThrow(InvalidNoteError);
    expect(() => commitment({ ...n, blinding: -1n })).toThrow(InvalidNoteError);
  });
});

describe("nullifier", () => {
  it("is deterministic per note, key and position", () => {
    const n = makeNote(10n);
    expect(nullifier(n, ALICE_KEY, 3)).toBe(nullifier(n, ALICE_KEY, 3));
  });

  it("depends on key and leaf position", () => {
    const n = makeNote(10n);
    expect(nullifier(n, ALICE_KEY, 3)).not.toBe(nullifier(n, BOB_KEY, 3));
    expect(nullifier(n, ALICE_KEY, 3)).not.toBe(nullifier(n, ALICE_KEY, 4));
  });

  it("is not the commitment", () => {
    const n = makeNote(10n);
    expect(nullifier(n, ALICE_KEY, 0)).not.toBe(commitment(n));
  });

  it("rejects a bad leaf index", () => {
    expect(() => nullifier(makeNote(1n), ALICE_KEY, -1)).toThrow(RangeError);
  });
});

describe("note bounds", () => {
  it("accepts the largest value, asset id and blinding", () => {
    const n = {
      value: MAX_NOTE_VALUE,
      assetId: MAX_ASSET_ID,
      ownerKey: deriveOwnerKey(ALICE_KEY),
      blinding: MAX_BLINDING,
    };
    expect(() => assertValidNote(n)).not.toThrow();
    expect(isHash(commitment(n))).toBe(true);
  });

  it("accepts asset id 0 and rejects one past each upper bound", () => {
    const n = makeNote(1n);
    expect(() => assertValidNote({ ...n, assetId: 0n })).not.toThrow();
    expect(() => assertValidNote({ ...n, value: MAX_NOTE_VALUE + 1n })).toThrow(InvalidNoteError);
    expect(() => assertValidNote({ ...n, assetId: MAX_ASSET_ID + 1n })).toThrow(InvalidNoteError);
    expect(() => assertValidNote({ ...n, blinding: MAX_BLINDING + 1n })).toThrow(InvalidNoteError);
  });

  it("rejects a value that is not a bigint", () => {
    const n = makeNote(1n);
    expect(() => assertValidNote({ ...n, value: 5 as unknown as bigint })).toThrow(InvalidNoteError);
  });
});

describe("commitment inputs", () => {
  it("changes when any one field of the note changes", () => {
    const base = makeNote(10n);
    const c = commitment(base);
    expect(commitment({ ...base, value: base.value + 1n })).not.toBe(c);
    expect(commitment({ ...base, assetId: base.assetId + 1n })).not.toBe(c);
    expect(commitment({ ...base, blinding: base.blinding + 1n })).not.toBe(c);
    expect(commitment({ ...base, ownerKey: deriveOwnerKey(BOB_KEY) })).not.toBe(c);
  });
});

describe("hashDomain domain bounds", () => {
  it("rejects an empty domain and a domain longer than 255 bytes", () => {
    expect(() => hashDomain("", 1n)).toThrow(RangeError);
    expect(() => hashDomain("x".repeat(256), 1n)).toThrow(RangeError);
    expect(isHash(hashDomain("x".repeat(255), 1n))).toBe(true);
  });
});

describe("nullifier inputs", () => {
  it("depends on the leaf index and on the spending key", () => {
    const note = makeNote(7n);
    const n0 = nullifier(note, ALICE_KEY, 0);
    expect(nullifier(note, ALICE_KEY, 1)).not.toBe(n0);
    expect(nullifier(note, BOB_KEY, 0)).not.toBe(n0);
    expect(nullifier(note, ALICE_KEY, 0)).toBe(n0);
  });
});
