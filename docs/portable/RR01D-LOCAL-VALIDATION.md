# RR-01D — Portable candidate local validation

Date: 2026-12-06. Status: **PASS, scoped local validation only**.
Production release and external distribution remain on HOLD.

## 1. Candidate and source identity

- Portable branch: `feat/scopeproof-portable-review-candidate`.
- Tested source: `53d3a745108aae9fd34ed9ec6c95779552c2a072`.
- Server binding change: `44e0920cf0b5bba05ec610ba84a804f6a61fe954` (CI 47708904301, success).
- Client context change: tested source above (CI 47710194091, verify job 146273843750, success).
- Local full check: 727/727 tests passed; targeted workspace: 7/7; targeted admission: 14/14 at server change.
- Candidate directory: `.forge/portable-candidate-2Z5rVg`.
- Build: 272 transformed modules; 6.27 s; PASS. Build remains unregistered and undeployed by the generator.
- Preflight: PASS; 26 own frontend modules, two backend files, sole declared scope `read:jira-work`.
- `npm ci --ignore-scripts`: 55 packages installed; `npm audit --omit=dev`: zero reported vulnerabilities at test time.
- Observed versions: @forge/api 8.4.0, @forge/resolver 2.0.2, @forge/manifest 13.9.1, glob 14.0.6, minimatch 11.0.10, undici 7.30.3.
- The deprecated whatwg-encoding dependency and Vite large PDF/font chunk warnings were non-blocking; no new dependency changes were introduced for this candidate.

### Candidate SHA-256 inventory (operator preflight)

| Path | SHA-256 |
|---|---|
| `manifest.yml` | `82ee4e2d251d8a2e3482c292ab9d99ee57b62138e91bb37efb073c23f2163019` |
| `package.json` | `5072de7812b3d410b3dc7815f0a87f77fef7ebd3c39c420527af727411484692` |
| `package-lock.json` | `87a56f04d99319b5dedd9082559d90df9b859322a6b7a9922f6b215a9ebcb70c` |
| `src/portable/admission.js` | `ec08e96249cee455b596791c5f301248f7d02ade4c7dec31f37a79341e746d93` |
| `src/portable/resolver.js` | `cb91f1b2770e7fcb0d49bdc9f758d6514478fdeb18cb9a6e928051bbf327d89d` |
| `BUILD-AUDIT.json` | `94f591301df9706487b16f7c5a052f24833dd639ca65d94dc53b7577e8d39dc4` |
| `dist/assets/_commonjsHelpers-_d1bhYXs.js` | `5f8bdcff81c8777f5d94bc007292b1de751202bcd4d00ed215ca36aaf524598e` |
| `dist/assets/index-BHO6gP2n.css` | `230366c46ba0cd9131581d6cdbfbdb0d28dfd22acae9eab2e959c1fa941fc6f0` |
| `dist/assets/index-BpYTZq1c.js` | `d38407604a6452fb9746ca1f313267e0d310a82c70a1a4395f7351f207166c6b` |
| `dist/assets/index-Bwtcze9U.js` | `70ecd955ccd97be5a0f23204df0dd0933fc09782274d7baf99cb834bcab0bc64` |
| `dist/assets/index-DtIhMnb9.js` | `2a2bd3933a6b75565a5dd41b5047f490083b4d754fc6f9a0e1ebe605096a54b3` |
| `dist/assets/pdfmake-CWbGyehn.js` | `12ba35fa4eb838481ab0c7d30373c023db8aeea165b7bdf2a51d3f1be1515268` |
| `dist/assets/vfs_fonts-CaKiOCYs.js` | `8840b44b1ee792a3b21e979c803b0986c1efc0dc88ee53dc98c2e0ffb12bd975` |
| `dist/icons/scopeproof.svg` | `c4f0f50a4d29dfe0b02f151d8f53f6420995627d9556f99df248eed73fc5cecf` |
| `dist/index.html` | `7f83a9ae50b1c6e48b9e7327165fbf41c4d1c64154ec5f04d78fe0865a3e02b5` |

## 2. Browser laboratory

Local harness supplied to operator: `ScopeProof-RR01D3-lab.mjs`, SHA-256 `4f3b40df8d1a7646643589c7f04d2036489ce7211d252e22f01c0be0cd83cd05` (supplied artifact, not independently hashed on operator PC).

The harness checks HEAD, tracked cleanliness, all 15 file hashes and the exact dist inventory before listening; it serves the verified dist bytes from memory with injected instrumentation and restrictive CSP on loopback. The operator reported browser origin `http://127.0.0.1:55651` and the following results. The separate startup console transcript was not supplied; the hash guard is confirmed from the supplied harness source, and the earlier operator preflight independently reports the hashes. This is not an independent attestation of the operator's running process.

| Control | Result |
|---|---|
| 01 Initial admission | PASS |
| 02 Local mutation | PASS |
| 03 Matching context retains session | PASS |
| 04 Changed context invalidates | PASS |
| 05 Mismatched grant denied | PASS |
| 06 New admission starts empty | PASS |
| 07 Unavailable context invalidates | PASS |
| 08 Malformed context denied before resolver | PASS |
| 09 Context change during admission denied | PASS |
| 10 Return to first issue empty | PASS |
| 11 Observed bridge and storage | PASS |

Initial report: 16 getContext, five portableAdmission invocations, all empty payloads, zero unexpected operations. Final cumulative report: 45 getContext, six portableAdmission invocations, all empty payloads, zero unexpected operations, observedOther empty. The final counts are cumulative across tests and subsequent operator actions, not per-operation costs. Local/session storage keys, IndexedDB databases, Cache Storage entries (cache names) and service worker registrations were all zero at the reported snapshots. The favicon 404 was non-blocking.

## 3. Functional and offline regression

The first report pair at revision 1 was an incomplete setup and was not accepted as the revalidation experiment. The operator reset and used UI automation (buttons and forms) to complete the intended scenario:

- R5: two mandatory requirements, two passing recorded evidence items, explicit local acceptance, coverage 2/2, minimum actions 0, retained evidence 2 (`RR01D4_BASELINE=PASS`).
- R6: browser offline mode (`navigator.onLine === false`), publish RQ-01 v2, coverage 1/2, revalidation required, minimum actions 2, retained evidence 1 (`RR01D4_OFFLINE=PASS`). JSON download requested offline; PDF obtained afterward.
- RQ-01 v1 evidence becomes outdated, RQ-02 v1 evidence stays current. Historical acceptance remains linked to both original v1 records. Seven audit events, including one revalidation event.
- Fixed-scope equal-unit-cost theoretical comparison: full recovery 3 operations, selective recovery 2, avoided 1 (33.33%). No measured time or financial savings.
- Both supplied R6 files match the expected state. JSON uses report-local R1/R2/E1/E2 references and omits original issue identity and free text in this scenario. PDF retains issue key and free text by design, with local-only warnings. Neither format certifies test execution, authenticated approval or anonymity.

- `scopeproof-portable-local-r6.json` (generated 2026-12-06T22:47:10.852Z): SHA-256 `9e5ae7ea641f070ed4f526f0f78db3b2830c6955ebc5947a022e4bd781f485bc`. Digest of supplied copy.
- `scopeproof-portable-local-r6.pdf` (generated 2026-12-06T22:48:33.480Z): SHA-256 `9298d39d98e76322ecf7186e0bccd205afc9bc399fbc891079217a1220fe164e`. Digest of supplied copy.

Final operator `git status --short`: empty.

## 4. Scope, residual risks and next gate

- This is a loopback laboratory with a simulated Forge host and simulated admission capability, not a real Jira/Forge production execution. Local checks do not certify continuing permissions, isolation across all hosts, or absence of all platform telemetry. CSP and instrumentation bound the observation; uninstrumented behavior is not excluded.
- Context checks on entry and browser events are supplemental consistency controls, not trusted authorization. Silent host changes, stale host context, and an already-started export may evade timely invalidation. No secure memory erasure claim.
- Offline PASS applies to the tested local operation after admission; no claim of offline initial admission, live host availability or full offline Forge use.
- npm audit is a point-in-time advisory result, not an absolute security guarantee. Preflight hashes identify observed bytes, not independently reproduced builds.
- RR-01D scoped local validation may close upon owner acceptance and versioned evidence. RR-01E must prepare the exact registered candidate without creating a new app; validate its manifest/identity and integrity before any deployment. RR-01F requires controlled real-platform acceptance. RR-02/privacy applicability and P5/P6 remain open before external distribution; review RR-06/RR-07 residual risks and disclosures.
- No deploy, registration, installation, distribution, new scope or billing action is authorized by this record. Preserve the historical candidate and evidence; keep external sharing on HOLD.
