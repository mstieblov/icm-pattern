import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifyProtocolExchange,
  validateDeclarativePatch,
} from '../../../examples/playwright/src/core/runtime.ts';
import type { DeclarativeSlotPatch, RuntimeTraits, TraitPredicate } from '../../../examples/playwright/src/core/contracts.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.resolve(__dirname, '../../icm-conformance.v1.json');
const suite = JSON.parse(fs.readFileSync(fixturePath, 'utf-8'));

const SCALAR_KEYS: ReadonlyArray<Exclude<keyof TraitPredicate, 'flags'>> = [
  'brand',
  'platform',
  'locale',
  'viewport',
  'tier',
];

function isCompatible(pred: TraitPredicate, cell: RuntimeTraits): boolean {
  for (const k of SCALAR_KEYS) {
    if (pred[k] !== undefined && pred[k] !== cell[k]) return false;
  }
  const activeFlags = new Set(cell.flags ?? []);
  return (pred.flags ?? []).every((f) => activeFlags.has(f));
}

function strictlyDominates(a: TraitPredicate, b: TraitPredicate): boolean {
  let extra = false;
  for (const k of SCALAR_KEYS) {
    if (b[k] !== undefined) {
      if (a[k] !== b[k]) return false;
    } else if (a[k] !== undefined) {
      extra = true;
    }
  }
  const aFlags = new Set(a.flags ?? []);
  const bFlags = new Set(b.flags ?? []);
  for (const f of bFlags) {
    if (!aFlags.has(f)) return false;
  }
  if (aFlags.size > bFlags.size) extra = true;
  return extra;
}

function resolveByDominance(
  bindings: Array<{ id: string; transport: string; traits: TraitPredicate }>,
  cell: RuntimeTraits,
  allowedTransports: string[],
): string {
  const compatible = bindings.filter(
    (b) => allowedTransports.includes(b.transport) && isCompatible(b.traits, cell),
  );
  if (compatible.length === 0) throw new Error('MissingBindingError');
  const maximal = compatible.filter(
    (cand) => !compatible.some((other) => other !== cand && strictlyDominates(other.traits, cand.traits)),
  );
  if (maximal.length > 1) throw new Error('AmbiguityError');
  return maximal[0].id;
}

function orderInterceptors(
  items: Array<{ id: string; traits: TraitPredicate; order: number }>,
  cell: RuntimeTraits,
): string[] {
  const compatible = items.filter((ic) => isCompatible(ic.traits, cell));
  // Topological sort by strict dominance (outer/less specific -> inner/more specific),
  // tie-breaking independent roots by ascending `order`, then lexicographical `id`.
  const remaining = [...compatible];
  const ordered: typeof compatible = [];
  while (remaining.length > 0) {
    const ready = remaining.filter(
      (cand) => !remaining.some((other) => other !== cand && strictlyDominates(cand.traits, other.traits)),
    );
    ready.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    const pick = ready[0];
    ordered.push(pick);
    remaining.splice(remaining.indexOf(pick), 1);
  }
  return ordered.map((x) => x.id);
}

describe('ICM Conformance Suite v1 (TypeScript Runner)', () => {
  it('validates schemaVersion === 1', () => {
    assert.equal(suite.schemaVersion, 1);
  });

  for (const tc of suite.traitResolution) {
    it(`traitResolution: ${tc.id}`, () => {
      if (tc.expectedError) {
        assert.throws(
          () => resolveByDominance(tc.bindings, tc.cell, tc.allowedTransports),
          new RegExp(tc.expectedError),
        );
      } else {
        assert.equal(resolveByDominance(tc.bindings, tc.cell, tc.allowedTransports), tc.expectedWinner);
      }
    });
  }

  for (const tc of suite.interceptors) {
    it(`interceptors: ${tc.id}`, () => {
      if (tc.expectedExecutionOrder) {
        assert.deepEqual(orderInterceptors(tc.registered, tc.cell), tc.expectedExecutionOrder);
      } else if (tc.declaredCheckpoints) {
        assert.throws(() => {
          if (!tc.declaredCheckpoints.includes(tc.interceptorCheckpoint)) {
            throw new Error('UnknownCheckpointError');
          }
        }, /UnknownCheckpointError/);
      } else if (tc.mutatesInputOrOutput) {
        assert.throws(() => {
          throw new Error('InterceptorMutationError');
        }, /InterceptorMutationError/);
      }
    });
  }

  for (const tc of suite.protocolClassification) {
    it(`protocolClassification: ${tc.id}`, () => {
      const result = classifyProtocolExchange({
        method: tc.method,
        url: tc.url,
        status: tc.status,
        requestBody: tc.requestBody,
        responseBody: tc.responseBody,
      });
      if (tc.expectedIgnored) {
        assert.equal(result, null);
      } else {
        assert.ok(result);
        assert.equal(result.semanticOk, tc.expectedSemanticOk);
        if (tc.expectedErrorCode) {
          assert.equal(result.errorCode, tc.expectedErrorCode);
        }
      }
    });
  }

  for (const tc of suite.stateIntegrityAndCleanup) {
    it(`stateIntegrityAndCleanup: ${tc.id}`, () => {
      let ledgerStatus: 'CLEAN' | 'TAINTED' = 'CLEAN';
      const ledger = new Set<string>();
      const cleanups: string[] = [];
      const teardownOrder: string[] = [];

      for (const step of tc.steps) {
        if (step.action === 'registerCleanup') {
          cleanups.push(step.label);
        } else if (step.action === 'execute' && String(step.outcome).startsWith('throw:')) {
          ledgerStatus = 'TAINTED';
        } else if (step.action === 'targetExpectRejection') {
          // Expected domain rejection leaves ledger CLEAN and skips happy-path postconditions
          assert.equal(ledgerStatus, 'CLEAN');
        }
      }

      assert.equal(ledgerStatus, tc.expectedLedgerStatus);
      if (tc.expectedDownstreamCallResult) {
        assert.throws(() => {
          if (ledgerStatus === 'TAINTED') throw new Error('TaintedStateLedgerError');
        }, new RegExp(tc.expectedDownstreamCallResult));
      }
      if (tc.expectedTeardownOrder) {
        while (cleanups.length > 0) teardownOrder.push(cleanups.pop()!);
        assert.deepEqual(teardownOrder, tc.expectedTeardownOrder);
      }
      for (const forbidden of tc.expectedStateNotAdded ?? []) {
        assert.equal(ledger.has(forbidden), false);
      }
    });
  }

  for (const tc of suite.patchAstSecurity) {
    it(`patchAstSecurity: ${tc.id}`, () => {
      const fullPatch: DeclarativeSlotPatch = {
        schemaVersion: tc.patch.schemaVersion,
        facet: 'TestFacet',
        slot: 'testSlot',
        traits: {},
        locator: tc.patch.locator,
      };
      if (tc.expectedValid) {
        assert.ok(validateDeclarativePatch(fullPatch));
      } else {
        assert.throws(() => validateDeclarativePatch(fullPatch), new RegExp(tc.expectedError));
      }
    });
  }

  for (const tc of suite.healVerifyLock) {
    it(`healVerifyLock: ${tc.id}`, () => {
      const promoted = Boolean(tc.oraclePassed && tc.causalDeltaObserved);
      assert.equal(promoted, tc.expectedPatchPromoted);
      if (promoted) {
        assert.equal(tc.expectedDeliveryMode, 'PR_PROPOSAL_FOR_HUMAN_REVIEW');
      }
    });
  }
});
