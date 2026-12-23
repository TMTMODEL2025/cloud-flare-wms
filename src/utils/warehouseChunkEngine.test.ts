import test from "node:test";
import assert from "node:assert/strict";
import {
  STOCK_HASH_PARTITION_COUNT,
  buildDirtyStockChunkUpdates,
  buildDailyBucketDocId,
  extractDateYmdFromTimestamp,
  hashRecordIdToPartition,
  packRecordsIntoDailyBuckets,
  packRecordsIntoStockChunks,
  resolvePrimaryStockChunkId,
  unpackAndMergeDailyBuckets,
  unpackAndMergeStockChunks,
} from "./warehouseChunkEngine";

interface MockStockItem {
  id: string;
  batch: string;
  location: string;
  weightKg: number;
  updatedAt: string;
}

interface MockTxItem {
  id: string;
  batch: string;
  dateYmd: string;
  timestamp: string;
  updatedAt: string;
}

test("packs 3,500 stock items into ~16 hash-partitioned chunks under 620KB and unpacks 100% losslessly", () => {
  const items: MockStockItem[] = Array.from({ length: 3500 }, (_, i) => ({
    id: `COIL-B${String(i + 1).padStart(7, "0")}`,
    batch: `B${String(i + 1).padStart(7, "0")}`,
    location: `E7/${(i % 12) + 1}`,
    weightKg: 4500 + (i % 500),
    updatedAt: "2026-12-13T10:00:00.000Z",
  }));

  const chunks = packRecordsIntoStockChunks("coil_stk", items);

  // 3,500 items / 16 partitions ~= 219 items per partition -> exactly 16 chunk docs (218x reduction!)
  assert.equal(chunks.length, STOCK_HASH_PARTITION_COUNT);
  for (const chunk of chunks) {
    assert.ok(chunk.itemCount > 0 && chunk.itemCount <= 320);
    assert.ok(chunk.approxBytes < 620_000);
    assert.match(chunk.id, /^coil_stk_p\d{2}_s\d{2}$/);
  }

  const unpacked = unpackAndMergeStockChunks(chunks);
  assert.equal(unpacked.length, 3500);
  const byId = new Map(unpacked.map((r) => [r.id, r]));
  assert.equal(byId.get("COIL-B0000001")?.location, "E7/1");
  assert.equal(byId.get("COIL-B0003500")?.weightKg, 4500 + (3499 % 500));
});

test("single-item scan/update only dirties 1 partition chunk (O(1) write)", () => {
  const singleUpdate: MockStockItem = {
    id: "COIL-B0001234",
    batch: "B0001234",
    location: "H7/3",
    weightKg: 5120,
    updatedAt: "2026-12-13T11:30:00.000Z",
  };

  const dirty = buildDirtyStockChunkUpdates("coil_stk", [singleUpdate]);
  assert.equal(dirty.length, 1);

  const primary = resolvePrimaryStockChunkId("coil_stk", singleUpdate.id);
  assert.equal(dirty[0].docId, primary.docId);
  assert.equal(dirty[0].bucketIndex, hashRecordIdToPartition(singleUpdate.id));
  assert.deepEqual(dirty[0].itemsToSet[singleUpdate.id], singleUpdate);
});

test("hybrid merge overrides legacy records with chunk updates and respects tombstones", () => {
  const legacy: MockStockItem[] = [
    {
      id: "RM-001",
      batch: "RM001",
      location: "OLD-LOC",
      weightKg: 1000,
      updatedAt: "2026-12-10T08:00:00.000Z",
    },
    {
      id: "RM-002",
      batch: "RM002",
      location: "B01",
      weightKg: 2000,
      updatedAt: "2026-12-10T08:00:00.000Z",
    },
    {
      id: "RM-003",
      batch: "RM003",
      location: "B02",
      weightKg: 3000,
      updatedAt: "2026-12-10T08:00:00.000Z",
    },
  ];

  const chunks = packRecordsIntoStockChunks(
    "rm_stk",
    [
      {
        id: "RM-001",
        batch: "RM001",
        location: "NEW-LOC",
        weightKg: 900,
        updatedAt: "2026-12-13T09:00:00.000Z",
      },
    ],
    {
      deletedIds: { "RM-002": "2026-12-13T09:05:00.000Z" },
    }
  );

  const merged = unpackAndMergeStockChunks(chunks, legacy);
  const byId = new Map(merged.map((r) => [r.id, r]));

  assert.equal(merged.length, 2);
  assert.equal(byId.get("RM-001")?.location, "NEW-LOC");
  assert.equal(byId.has("RM-002"), false); // Tombstoned!
  assert.equal(byId.get("RM-003")?.location, "B02"); // Legacy preserved!
});

test("packs high-volume daily records into sharded daily buckets and filters date ranges cleanly", () => {
  const txs: MockTxItem[] = [];
  // 600 records on 2026-12-13 -> should auto-shard into 3 buckets (250 + 250 + 100)
  for (let i = 0; i < 600; i += 1) {
    txs.push({
      id: `TX-D1-${i}`,
      batch: `B${i}`,
      dateYmd: "2026-12-13",
      timestamp: "2026-12-13 09:00:00",
      updatedAt: "2026-12-13T09:00:00.000Z",
    });
  }
  // 50 records on 2026-12-12 -> 1 bucket
  for (let i = 0; i < 50; i += 1) {
    txs.push({
      id: `TX-D0-${i}`,
      batch: `P${i}`,
      dateYmd: "2026-12-12",
      timestamp: "2026-12-12 14:00:00",
      updatedAt: "2026-12-12T14:00:00.000Z",
    });
  }

  const buckets = packRecordsIntoDailyBuckets("coil_tx", txs, (r) => r.dateYmd);
  assert.equal(buckets.length, 4);
  assert.equal(buckets[0].id, buildDailyBucketDocId("coil_tx", "2026-12-12", 1));
  assert.equal(buckets[1].id, buildDailyBucketDocId("coil_tx", "2026-12-13", 1));
  assert.equal(buckets[2].id, buildDailyBucketDocId("coil_tx", "2026-12-13", 2));
  assert.equal(buckets[3].id, buildDailyBucketDocId("coil_tx", "2026-12-13", 3));

  const allUnpacked = unpackAndMergeDailyBuckets(buckets);
  assert.equal(allUnpacked.length, 650);

  const onlyToday = unpackAndMergeDailyBuckets(buckets, [], {
    startDate: "2026-12-13",
    endDate: "2026-12-13",
    getDateYmd: (r) => r.dateYmd,
  });
  assert.equal(onlyToday.length, 600);
});

test("extractDateYmdFromTimestamp normalizes ISO, DD/MM/YYYY, and Thai Buddhist Era dates", () => {
  assert.equal(extractDateYmdFromTimestamp("2026-12-13 08:30:00"), "2026-12-13");
  assert.equal(extractDateYmdFromTimestamp("2026-12-13T08:30:00.000Z"), "2026-12-13");
  assert.equal(extractDateYmdFromTimestamp("13/12/2026 08:30"), "2026-12-13");
  assert.equal(extractDateYmdFromTimestamp("13/12/2569 08:30"), "2026-12-13");
});
