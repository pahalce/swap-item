import { array, number, object, parse } from "valibot";
import { expect, it } from "vite-plus/test";
import { proposalId } from "../exchange/domain.ts";
import { listing } from "../item/domain.ts";
import { createSearch } from "./application.ts";
import type { Position } from "./domain.ts";
import type { MatchingRepository } from "./ports.ts";

function fixture(count: number) {
  const items = parse(
    array(object({ ...listing.entries, pending: number() })),
    Array.from({ length: count }, (_, i) => ({
      id: String(i),
      owner: String(i),
      revision: 1,
      pending: 0,
      tags: ["本"],
      criteria: [["本"]],
    })),
  );
  const saved: Array<string> = [];
  let cursor: Position | null = null;
  const repository: MatchingRepository = {
    listings: async () => items,
    loadPosition: async () => cursor,
    savePosition: async (value) => {
      cursor = value;
    },
    propose: async (id) => {
      saved.push(id);
      return true;
    },
  };
  return { repository, saved };
}
const hash = async (signature: string) => parse(proposalId, signature);
const now = () => 1;

it("保存直前に候補が無効になった時、新規提案の上限まで次の候補を保存すること", async () => {
  // Arrange
  const { repository, saved } = fixture(3);
  const search = createSearch(
    {
      ...repository,
      propose: async (...args) => (args[0] === "0.1_1.1" ? false : repository.propose(...args)),
    },
    hash,
    now,
    { created: 1, steps: 100, attempts: 10 },
  );

  // Act
  await search();

  // Assert
  expect(saved).toEqual(["0.1_2.1"]);
});

it("探索を一歩ずつ中断して再開した時、直接交換を先に全循環を一度ずつ扱うこと", async () => {
  // Arrange
  const { repository, saved } = fixture(3);
  repository.propose = async (id) => {
    saved.push(id);
    return false;
  };
  const search = createSearch(repository, hash, now, { steps: 1, attempts: 10, created: 10 });

  // Act
  await search();
  const first = await repository.loadPosition();
  for (let i = 0; i < 100 && (await repository.loadPosition()); i++) {
    await search();
  }

  // Assert
  expect(first).not.toBeNull();
  expect(await repository.loadPosition()).toBeNull();
  expect(saved).toEqual(["0.1_1.1", "0.1_2.1", "1.1_2.1", "0.1_1.1_2.1", "0.1_2.1_1.1"]);
});

it("40人全員の希望が一致して既知の候補しかない時、保存試行を40件で打ち切ること", async () => {
  // Arrange
  const { repository, saved } = fixture(40);
  repository.propose = async (id) => {
    saved.push(id);
    return false;
  };

  // Act
  await createSearch(repository, hash, now)();

  // Assert
  expect(saved).toHaveLength(40);
  expect(await repository.loadPosition()).not.toBeNull();
});
