# RR-01E — Registered release candidate preparation

Date: 2026-12-06. Status: **PASS — local preparation and read-only Forge checks**.
Production deployment and external distribution remain on HOLD.

## 1. Identity and continuity

- Branch: `feat/scopeproof-portable-review-candidate`.
- Tested code: `53d3a745108aae9fd34ed9ec6c95779552c2a072`.
- Documentary baseline: `712ee68370aa8dd69a52d9f96680bdf1927a86fe` (CI 47712861987, success).
- Source: `.forge/portable-candidate-2Z5rVg`.
- Release candidate: `.forge/portable-release-53d3a74`.
- Existing app: `ari:cloud:ecosystem::app/fd221aba-60e8-4fd4-adcb-60945734e765`.
- Operator reports `RR01E_SOURCE_HASHES=PASS 15/15`, `RR01E_PREPARE=PASS`, `RR01E_VERIFY=PASS` and `PORTABLE_DEPLOYMENT=NOT_EXECUTED`.
- The reported manifest change is limited to the existing app ID; the other 14 inventoried files match the RR-01D candidate. The original candidate remains preserved.
- The manifest retains the historical template warning comment. It is not a YAML setting or permission and does not grant release authority.

### Release candidate inventory (operator-reported SHA-256)

| Path | SHA-256 |
|---|---|
| `manifest.yml` | `352b7985933b1daddc15028fd2e8d5aaef624156365b1d48a13f84acf9949858` |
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

## 2. Dependency and lint acceptance

- `npm ci --ignore-scripts`: 55 packages installed; 56 audited. `npm audit --omit=dev`: zero reported vulnerabilities at observation time.
- Installed critical versions: @forge/api 8.4.0, @forge/resolver 2.0.2, @forge/manifest 13.9.1, glob 14.0.6, minimatch 11.0.10, undici 7.30.3.
- `forge lint`: `No issues found.` CLI 15.0.0 reported that 16.0.0 was available. No CLI upgrade or automatic fix was performed in the observed procedure.
- Manifest: one Jira issue panel, one resolver, sole scope `read:jira-work`, runtime nodejs24.x, memory 256 MB, arm64, existing app ID. No new permissions declared.
- Post-lint verification repeated successfully; all 15 source hashes and the release inventory matched the reported references. `git status --short` empty.

## 3. Read-only platform observations

| Environment | ID | Reported lastDeployedAt (UTC) | Installed sites observed |
|---|---|---|---:|
| DEVELOPMENT | `24272123-a350-4a18-bf26-d80416888fa8` | 2026-12-03T21:06:53.279Z | 3 |
| STAGING | `b0e8bd25-2a61-4a8b-af19-b4cd9c678ede` | 2026-12-03T20:41:22.725Z | 0 |
| PRODUCTION | `b5eb00a3-ed77-4512-874a-7ab199eff874` | 2026-12-03T20:41:22.727Z | 0 |

`forge deploy list --json` returned one successful entry: 2026-12-03T21:06:36.666Z, environmentKey `default`, major version 2, buildTag N/A. This is the observed history, not proof that other environments have never been deployed. The difference from environment timestamps is retained as an unresolved observation.

`forge install list --json` returned three development Jira installations (major 2, latest, appVersion 2, Up-to-date): scopeproof-release-qa, one-atlas-eiyj, scopeproof-auth-dev-qa. No production or staging installation appeared. These observations do not establish the version of the candidate running on any site; the new candidate has not been deployed by this procedure.

## 4. Gate and limitations

RR-01E technical acceptance is satisfied within the observed local and read-only scope; formal closure follows owner acceptance and publication with successful CI. Evidence is operator-reported and is not independent full dependency-byte verification or reproducible-build proof. A clean lint and audit do not certify live behavior or absolute security.

Preserve the release candidate and historical evidence. Before controlled platform validation, close or explicitly resolve the privacy release gate (P5/P6 and RR-02), document RR-06/RR-07 residual risks and obtain separate owner authorization for the precise environment and site. RR-01F requires real-platform acceptance; the production guard is tested only in simulations so far. Do not register another app, deploy, install, upgrade, distribute, change billing or submit privacy declarations on the authority of this document.
