/**
 * The worked example. It prints the four verdicts and the receipt hash.
 *
 *   npm run example:verdict
 *
 * It reads three files: an issued passport, a policy and a decision. It checks
 * the passport against its own hash, pins the policy, runs VERITAS, then writes
 * a receipt and checks that receipt.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Passport, verifyPassport } from '@nexus/intent';
import {
  type Decision,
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

const passport = readJson('passport.json') as Passport;
const policy = readJson('policy.json') as Policy;
const decision = readJson('decision.json') as Decision;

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
    passport: passport as PassportView,
    policy,
    pin,
    now: NOW,
    issuedAt: NOW,
  });

  console.log('');
  for (const verdict of receipt.verdicts) {
    const codes = verdict.findings.map((finding) => finding.code).join(', ');
    console.log(line(verdict.id, codes ? `${verdict.status}  ${codes}` : verdict.status));
  }

  console.log('');
  console.log(line('overall', receipt.overall));
  const check = verifyReceipt(receipt);
  console.log(line('receipt', `${short(receipt.hash)}  ${check.reason}`));
  console.log('');
  console.log('The receipt holds the decision, passport and policy hashes.');
  console.log('An edit to any one of them makes verifyReceipt fail.');
}
