/**
 * The worked example. It prints the four verdicts and the receipt hash, then
 * does the same with an edited decision, so you can see the check reject it.
 *
 *   npm run example:verdict
 *
 * It reads three files: an issued passport, a policy and a decision. It checks
 * the passport against its own hash, pins the policy, runs VERITAS, then writes
 * a receipt and checks that receipt.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Passport, verifyPassport } from '@nexus/intent';
import {
  canonicalize,
  type Decision,
  type Evaluation,
  type EvidenceReceipt,
  evaluateDecision,
  hashDecision,
  issueReceipt,
  type PassportView,
  type Policy,
  pinPolicy,
  verifyReceipt,
} from '@nexus/veritas';

const HERE = dirname(fileURLToPath(import.meta.url));
const NOW = new Date('2026-12-10T10:00:00.000Z');

function readJson(name: string): unknown {
  return JSON.parse(readFileSync(join(HERE, name), 'utf8'));
}

function line(label: string, value: string): string {
  return `${label.padEnd(23)}${value}`;
}

function short(hash: string): string {
  return `${hash.slice(0, 16)}...`;
}

function printVerdicts(evaluation: Evaluation): void {
  for (const verdict of evaluation.verdicts) {
    const codes = verdict.findings.map((finding) => finding.code).join(', ');
    console.log(line(verdict.id, codes ? `${verdict.status}  ${codes}` : verdict.status));
  }
  console.log(line('overall', evaluation.overall));
  for (const verdict of evaluation.verdicts) {
    for (const finding of verdict.findings) {
      console.log(`  ${finding.code}: ${finding.message}`);
    }
  }
}

const passport = readJson('passport.json') as Passport;
const policy = readJson('policy.json') as Policy;
const decision = readJson('decision.json') as Decision;
const view = passport as PassportView;

console.log('CoreGuard NEXUS - worked verification example\n');
console.log(line('passport', `${passport.version}  ${short(passport.hash)}`));
console.log(line('policy', `${policy.policyId}  ${policy.version}`));
console.log(
  line(
    'decision',
    `${decision.decisionId}  ${decision.action}  ${decision.holdings.length} lines  ${decision.orderValueEgp} EGP`,
  ),
);

const passportCheck = verifyPassport(passport, NOW);
console.log(line('passport check', passportCheck.reason));
if (!passportCheck.valid) {
  console.log('\nThe passport does not check out, so the example stops.');
  process.exitCode = 1;
} else {
  const pin = pinPolicy(policy, NOW);
  console.log(line('policy pin', `${short(pin.hash)}  pinned ${pin.pinnedAt}`));

  const receipt = issueReceipt({
    decision,
    passport: view,
    policy,
    pin,
    now: NOW,
    issuedAt: NOW,
  });

  console.log('');
  printVerdicts(receipt);
  const check = verifyReceipt(receipt);
  console.log(line('receipt', `${short(receipt.hash)}  ${check.reason}`));

  // One edit: COMI goes from 10% to 50% of the portfolio. Nothing else changes.
  const tampered: Decision = {
    ...decision,
    holdings: decision.holdings.map((holding) =>
      holding.symbol === 'COMI' ? { ...holding, weight: 0.5 } : holding,
    ),
  };

  console.log('\n--- the same check, on an edited decision ---');
  console.log(line('edit', 'COMI weight 0.1 -> 0.5, nothing else'));
  console.log('');

  const badEvaluation = evaluateDecision({ decision: tampered, passport: view, policy, now: NOW });
  printVerdicts(badEvaluation);

  const badReceipt = issueReceipt({
    decision: tampered,
    passport: view,
    policy,
    pin,
    now: NOW,
    issuedAt: NOW,
  });
  console.log(
    line(
      'receipt',
      `${short(badReceipt.hash)}  ${verifyReceipt(badReceipt).reason}  overall ${badReceipt.overall}`,
    ),
  );

  // Now try to hide the failure. First write PASS into the bad receipt and
  // keep the old hash: the body no longer matches its hash.
  const { hash: _oldHash, ...body } = badReceipt;
  const lied = { ...body, overall: 'PASS' as const };
  const forged: EvidenceReceipt = { ...lied, hash: badReceipt.hash };
  console.log('');
  console.log(line('receipt with PASS', `old hash kept  ${verifyReceipt(forged).reason}`));

  // Then compute the hash again, as someone who knows the scheme would. The
  // receipt still fails: its overall no longer agrees with its verdicts.
  const rewritten: EvidenceReceipt = {
    ...lied,
    hash: createHash('sha256').update(canonicalize(lied), 'utf8').digest('hex'),
  };
  console.log(line('receipt with PASS', `hash recomputed  ${verifyReceipt(rewritten).reason}`));
  console.log(
    line(
      'receipt vs decision',
      hashDecision(tampered) === receipt.decisionHash ? 'same' : 'decision hash changed',
    ),
  );
  console.log('');
  console.log('The receipt names the decision by hash, and it holds both the overall');
  console.log('result and the four verdicts. An edit to the decision, or to the');
  console.log('receipt, is visible. The hash is not a signature: it shows an edit, it');
  console.log('does not stop one. A signing key is not built yet.');
}
