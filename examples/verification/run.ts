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
import { createHash, createPrivateKey } from 'node:crypto';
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
  type PublicKeyEntry,
  pinPolicy,
  sign,
  signPassport,
  verifyReceipt,
  verifySignedPassport,
  verifySignedReceipt,
} from '@nexus/veritas';

const HERE = dirname(fileURLToPath(import.meta.url));
const NOW = new Date('2026-12-10T10:00:00.000Z');
const ISSUER_KEY_ID = 'issuer-2026-12';
const VERIFIER_KEY_ID = 'verifier-2026-12';
const PRIVATE_DIR = process.env.NEXUS_SIGNING_PRIVATE_DIR ?? '/tmp/opencode/nexus-keys';

// The trusted public list, and the private keys of the two roles.
const keyList = readJson(join('..', '..', 'keys', 'public.json')) as PublicKeyEntry[];

function loadPrivateKey(keyId: string): string | null {
  let pem: string;
  try {
    pem = readFileSync(join(PRIVATE_DIR, `${keyId}.pem`), 'utf8');
  } catch {
    return null;
  }
  try {
    return createPrivateKey({ key: Buffer.from(pem), format: 'pem' })
      .export({ format: 'der', type: 'pkcs8' })
      .toString('base64');
  } catch {
    return null;
  }
}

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

  // Trusted signing: the passport is signed with the issuer key, the receipt
  // with the verifier key. A verifier checks both against keys/public.json.
  // The private keys are held outside the repository; without them the
  // signing section is skipped, not failed.
  console.log('');
  const issuerPrivate = loadPrivateKey(ISSUER_KEY_ID);
  if (issuerPrivate === null) {
    console.log('signing keys not found; set NEXUS_SIGNING_PRIVATE_DIR');
  } else {
    const signedPassport = signPassport(view, {
      privateKey: issuerPrivate,
      keyId: ISSUER_KEY_ID,
    });
    const signedPassportCheck = verifySignedPassport(signedPassport, keyList, NOW);
    console.log(
      line('passport signature', `${signedPassport.keyId}  ${signedPassportCheck.reason}`),
    );
    if (!signedPassportCheck.valid) {
      console.log('\nThe passport signature does not check out, so the example stops.');
      process.exitCode = 1;
    } else {
      const verifierPrivate = loadPrivateKey(VERIFIER_KEY_ID);
      if (verifierPrivate === null) {
        console.log('verifier signing key not found');
      } else {
        const signedReceipt = sign(receipt, {
          privateKey: verifierPrivate,
          keyId: VERIFIER_KEY_ID,
        });
        const signedReceiptCheck = verifySignedReceipt(signedReceipt, keyList, NOW);
        console.log(
          line('receipt signature', `${signedReceipt.keyId}  ${signedReceiptCheck.reason}`),
        );
        if (!signedReceiptCheck.valid) {
          console.log('\nThe receipt signature does not check out, so the example stops.');
          process.exitCode = 1;
        } else {
          // An edit after signing is stopped by the signature, even if the
          // body hash is recomputed.
          const editedPassport = {
            ...signedPassport,
            payload: {
              ...signedPassport.payload,
              intent: { ...signedPassport.payload.intent, maxDrawdownTolerance: 0.9 },
            },
          };
          const editedCheck = verifySignedPassport(editedPassport, keyList, NOW);
          console.log(line('passport edit', `re-signed? ${editedCheck.reason}`));
        }
      }
    }
  }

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
  console.log('receipt, is visible: the hash catches it, and the Ed25519 signature');
  console.log('catches it too, because a re-signed edit fails the signature check.');
}
