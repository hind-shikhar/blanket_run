import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Bundle, Hub, HubStock, LedgerEvent } from '../domain/types';
import {
  bundleToItem,
  hubToItem,
  ledgerToItem,
  requestToItem,
  runToItem,
  shelterToItem,
  stockToItem,
  verifyStockInvariant,
  volunteerToItem,
  type DdbItem,
} from './ddb.ts';

export type FixtureSlice = 'hubs' | 'shelters' | 'volunteers' | 'ledger';

export const ALL_SLICES: FixtureSlice[] = ['hubs', 'shelters', 'volunteers', 'ledger'];

export interface LoaderOptions {
  only: FixtureSlice[];
  dryRun: boolean;
  tableName?: string;
  region: string;
}

export interface LoadResult {
  slicesLoaded: FixtureSlice[];
  slicesSkipped: FixtureSlice[];
  itemCount: number;
  items: DdbItem[];
  invariantOk: boolean;
  writtenCount: number;
}

export function parseOnlyFlag(raw?: string): FixtureSlice[] {
  if (!raw || !raw.trim()) return [...ALL_SLICES];
  const requested = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const valid = new Set<string>(ALL_SLICES);
  const unknown = requested.filter((s) => !valid.has(s));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown fixture slice(s): ${unknown.join(', ')}. Valid slices: ${ALL_SLICES.join(', ')}`
    );
  }
  return Array.from(new Set(requested)) as FixtureSlice[];
}

export function parseLoaderArgs(argv: string[]): LoaderOptions {
  let only: FixtureSlice[] = [...ALL_SLICES];
  let dryRun = false;
  let tableName = process.env.BLANKET_RUN_TABLE;
  let region = process.env.AWS_REGION ?? 'ap-south-1';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--only=')) {
      only = parseOnlyFlag(arg.slice('--only='.length));
    } else if (arg === '--only' && argv[i + 1]) {
      only = parseOnlyFlag(argv[++i]);
    } else if (arg.startsWith('--table=')) {
      tableName = arg.slice('--table='.length);
    } else if (arg === '--table' && argv[i + 1]) {
      tableName = argv[++i];
    } else if (arg.startsWith('--region=')) {
      region = arg.slice('--region='.length);
    } else if (arg === '--region' && argv[i + 1]) {
      region = argv[++i];
    }
  }

  return { only, dryRun, tableName, region };
}

export function resolveTableName(explicit?: string): string | undefined {
  if (explicit) return explicit;
  const outputsPath = resolve(process.cwd(), 'amplify_outputs.json');
  if (!existsSync(outputsPath)) return undefined;

  try {
    const parsed = JSON.parse(readFileSync(outputsPath, 'utf8')) as {
      custom?: { blanketRunTableName?: string };
    };
    return parsed.custom?.blanketRunTableName;
  } catch {
    return undefined;
  }
}

async function tryImportSlice<T>(relativeFile: string): Promise<T | null> {
  const fullPath = resolve(import.meta.dirname ?? process.cwd(), relativeFile);
  if (!existsSync(fullPath)) return null;
  return (await import(pathToFileURL(fullPath).href)) as T;
}

export async function buildFixtureItems(slices: FixtureSlice[]): Promise<{
  items: DdbItem[];
  slicesLoaded: FixtureSlice[];
  slicesSkipped: FixtureSlice[];
  invariantOk: boolean;
}> {
  const items: DdbItem[] = [];
  const slicesLoaded: FixtureSlice[] = [];
  const slicesSkipped: FixtureSlice[] = [];

  let loadedStock: HubStock[] = [];
  let loadedBundles: Bundle[] = [];
  let loadedLedger: LedgerEvent[] = [];

  if (slices.includes('hubs')) {
    const mod = await tryImportSlice<{
      hubs: Hub[];
      hubStock: HubStock[];
      bundles: Bundle[];
    }>('./hubs.ts');
    if (mod) {
      loadedStock = mod.hubStock;
      loadedBundles = mod.bundles;
      items.push(
        ...mod.hubs.map(hubToItem),
        ...mod.hubStock.map(stockToItem),
        ...mod.bundles.map(bundleToItem)
      );
      slicesLoaded.push('hubs');
    } else {
      slicesSkipped.push('hubs');
    }
  }

  if (slices.includes('shelters')) {
    const mod = await tryImportSlice<{
      shelters?: Array<Record<string, unknown> & { shelterId: string }>;
      requests?: Array<
        Record<string, unknown> & {
          requestId: string;
          shelterId: string;
          city: string;
          status: string;
          priority: string;
          neededBy: string;
        }
      >;
    }>('./shelters.ts');
    if (mod) {
      if (mod.shelters) items.push(...mod.shelters.map(shelterToItem));
      if (mod.requests) items.push(...mod.requests.map(requestToItem));
      slicesLoaded.push('shelters');
    } else {
      slicesSkipped.push('shelters');
    }
  }

  if (slices.includes('volunteers')) {
    const mod = await tryImportSlice<{
      volunteers?: Array<Record<string, unknown> & { volunteerId: string }>;
      runs?: Array<
        Record<string, unknown> & {
          runId: string;
          volunteerId: string;
          status: string;
        }
      >;
    }>('./volunteers.ts');
    if (mod) {
      if (mod.volunteers) items.push(...mod.volunteers.map(volunteerToItem));
      if (mod.runs) items.push(...mod.runs.map(runToItem));
      slicesLoaded.push('volunteers');
    } else {
      slicesSkipped.push('volunteers');
    }
  }

  if (slices.includes('ledger')) {
    const mod = await tryImportSlice<{
      ledgerEvents: LedgerEvent[];
    }>('./ledger.ts');
    if (mod) {
      loadedLedger = mod.ledgerEvents;
      items.push(...mod.ledgerEvents.map(ledgerToItem));
      slicesLoaded.push('ledger');
    } else {
      slicesSkipped.push('ledger');
    }
  }

  let invariantOk = true;
  if (slicesLoaded.includes('hubs') && slicesLoaded.includes('ledger')) {
    const report = verifyStockInvariant(loadedStock, loadedBundles, loadedLedger);
    invariantOk = report.ok;
    if (!report.ok) {
      const details = report.violations
        .map(
          (v) =>
            `${v.hubId}/${v.sku}: accounted=${v.totalAccounted} != intake=${v.intakeSum}`
        )
        .join('; ');
      throw new Error(`Stock invariant failed (§5): ${details}`);
    }
  }

  return { items, slicesLoaded, slicesSkipped, invariantOk };
}

export async function writeItemsToDynamo(
  items: DdbItem[],
  tableName: string,
  region: string
): Promise<number> {
  if (items.length === 0) return 0;

  let ddbPkg: typeof import('@aws-sdk/client-dynamodb');
  let docPkg: typeof import('@aws-sdk/lib-dynamodb');
  try {
    ddbPkg = await import('@aws-sdk/client-dynamodb');
    docPkg = await import('@aws-sdk/lib-dynamodb');
  } catch {
    throw new Error(
      'AWS SDK (@aws-sdk/client-dynamodb, @aws-sdk/lib-dynamodb) is not installed. Run with --dry-run or install dependencies after Amplify init.'
    );
  }

  const client = new ddbPkg.DynamoDBClient({ region });
  const doc = docPkg.DynamoDBDocumentClient.from(client);

  let written = 0;
  for (let i = 0; i < items.length; i += 25) {
    const chunk = items.slice(i, i + 25);
    let unprocessed = chunk.map((Item) => ({ PutRequest: { Item } }));
    let attempts = 0;

    while (unprocessed.length > 0 && attempts < 5) {
      const res = await doc.send(
        new docPkg.BatchWriteCommand({
          RequestItems: { [tableName]: unprocessed },
        })
      );
      const remaining = res.UnprocessedItems?.[tableName] ?? [];
      written += unprocessed.length - remaining.length;
      unprocessed = remaining as typeof unprocessed;
      attempts += 1;
      if (unprocessed.length > 0) {
        await new Promise((r) => setTimeout(r, 100 * 2 ** attempts));
      }
    }

    if (unprocessed.length > 0) {
      throw new Error(
        `Failed to write ${unprocessed.length} items to ${tableName} after retries.`
      );
    }
  }

  return written;
}

export async function loadFixtures(options: LoaderOptions): Promise<LoadResult> {
  const { items, slicesLoaded, slicesSkipped, invariantOk } =
    await buildFixtureItems(options.only);

  let writtenCount = 0;
  if (!options.dryRun) {
    const tableName = resolveTableName(options.tableName);
    if (!tableName) {
      throw new Error(
        'No DynamoDB table specified. Pass --table=<name>, set BLANKET_RUN_TABLE, provide amplify_outputs.json, or run with --dry-run.'
      );
    }
    writtenCount = await writeItemsToDynamo(items, tableName, options.region);
  }

  return {
    slicesLoaded,
    slicesSkipped,
    itemCount: items.length,
    items,
    invariantOk,
    writtenCount,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCli) {
  const opts = parseLoaderArgs(process.argv.slice(2));
  loadFixtures(opts)
    .then((res) => {
      console.log(
        `[fixtures] loaded=${res.slicesLoaded.join(',') || 'none'} skipped=${
          res.slicesSkipped.join(',') || 'none'
        } items=${res.itemCount} written=${res.writtenCount} invariant=${
          res.invariantOk ? 'OK' : 'FAILED'
        }${opts.dryRun ? ' (dry-run)' : ''}`
      );
    })
    .catch((err) => {
      console.error(`[fixtures] ERROR: ${(err as Error).message}`);
      process.exitCode = 1;
    });
}
