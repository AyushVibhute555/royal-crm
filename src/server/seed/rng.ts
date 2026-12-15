import { createHash } from "node:crypto";

export const SEED_ANCHOR = new Date("2026-12-15T10:00:00.000Z");
export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;

export interface SeedRng {
  next(): number;
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  weighted<T>(items: readonly { value: T; weight: number }[]): T;
}

export function createRng(seed = 20261215): SeedRng {
  let state = seed >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min: number, max: number): number {
    return Math.floor(next() * (max - min + 1)) + min;
  }

  function chance(probability: number): boolean {
    return next() < probability;
  }

  function pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error("Cannot pick from empty array");
    }
    const index = Math.floor(next() * items.length);
    const item = items[index];
    if (item === undefined) {
      throw new Error("Unexpected undefined pick");
    }
    return item;
  }

  function weighted<T>(items: readonly { value: T; weight: number }[]): T {
    const total = items.reduce((sum, entry) => sum + entry.weight, 0);
    let cursor = next() * total;
    for (const entry of items) {
      cursor -= entry.weight;
      if (cursor <= 0) {
        return entry.value;
      }
    }
    return items[items.length - 1]!.value;
  }

  return { next, int, chance, pick, weighted };
}

export function deterministicUuid(key: string): string {
  const hex = createHash("sha256")
    .update(`royal-infra-crm:${key}`)
    .digest("hex");
  const variantNibble = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variantNibble}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
