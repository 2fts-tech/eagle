# Viking Winch system requirements

This is a testable requirements catalogue for the Viking Winch Log Keeper.
Requirement IDs are stable references for test cases, coverage reports, review
findings, and the coursework portfolio.

## 1. Functional requirements

### 1.1 Identity, access, and context

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| FR-001 | Must | The application shall require an authenticated user before displaying or modifying operational data. | An unauthenticated API request receives HTTP 401 and the client presents the login flow. |
| FR-002 | Must | Clerk shall be the sole authentication provider. Microsoft accounts shall be supported through Clerk's Microsoft connection. Sign-up shall be by invitation only. | Only the Clerk sign-in is offered. Users signing in with email, or with Microsoft through Clerk, receive an access token and the operator/squadron context from their invitation. An uninvited user cannot create an account. |
| FR-003 | Must | The application shall resolve the authenticated user's squadron and prevent access to another squadron's data. | A principal requesting another squadron is rejected with HTTP 403 and no data is returned. |
| FR-004 | Must | The application shall resolve the active operator identity and use it when recording activity unless an explicitly permitted trainee/launcher identity is selected. | Stored records contain the selected service number and it belongs to the authorized squadron. |
| FR-005 | Must | The user shall be able to select an available winch belonging to the authorized squadron. | The winch selector lists only authorized winches; selecting one opens its day workflow. |
| FR-006 | Should | The user shall be able to open multiple winch tabs without opening the same winch twice. | A selected winch is not offered as another tab's available selection, while tabs remain independently navigable. |

### 1.2 Daily inspection and brought-forward data

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| FR-007 | Must | Before a winch is signed on for the day, the application shall require a Daily Inspection (DI). | A winch with no DI opens the inspection view and cannot proceed through the normal UI to sign-on. |
| FR-008 | Must | The DI shall record the operator, winch, squadron, and timestamp. The beta also records left and right drum as it is not the SSoT | A successful DI creates the winch's day, holding an `inspection` with the operator, time and entered hours. |
| FR-009 | Must | The inspection form shall accept non-negative integer drum totals and a non-negative numeric hours reading. | Invalid characters/negative values are rejected by the client and invalid API payloads are rejected. |
| FR-010 | Should | The application shall retrieve the latest brought-forward left/right launch numbers and most recent winch hours from the server. | Retrieval populates the inspection form and missing values are reported to the user. |
| FR-011 | Must | If the entered drum total differs from brought-forward data, the application shall identify the difference and record a correction when the inspection is signed. | The inspection sends both drum totals. The API compares them with its own brought-forward numbers and records a correction only for a drum that differs, or that has no number yet. |
| FR-012 | Must | A launch correction shall only be recorded with the day's DI, as one operation, from non-negative values within the supported integer range. | An invalid inspection receives HTTP 422 and a second one on the same day receives HTTP 409. If any part of an inspection fails, neither the DI nor any correction is saved. |

### 1.3 Sign-on and trainee recording

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| FR-013 | Must | After DI, the operator shall be able to sign on to the selected winch. | The operator, time and optional trainee are added to the `sign_ons` of the winch's day. |
| FR-014 | Should | The operator shall be able to add an optional trainee from the same squadron by their service number, and to change or remove them after signing on. | The operator confirms the trainee's initials before the trainee is persisted in the sign-on record. An unknown number and someone from another squadron are refused with the same message. The operator's own number is refused too. The API refuses all three at sign-on with HTTP 400. The app shows the trainee's service number and never their name, which is only in the exported spreadsheet. |
| FR-015 | Should | On reload, the application shall restore the latest sign-on and trainee state for the selected winch and day. | Existing day logs determine the displayed current operator/trainee and next workflow view. |
| FR-016 | Should | The launch workflow shall support selecting an active trainee/launcher where the UI exposes that operation. | A launch recorded for the active trainee stores that service number while remaining authorized to the squadron. |

### 1.4 Launch recording and correction

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| FR-017 | Must | The user shall be able to record a launch on the left or right drum. | The API creates a launch with the selected drum, operator, winch, squadron, and UTC timestamp. |
| FR-018 | Must | Numbered launches shall increment independently for each drum, starting at one when no previous numbered launch exists. | Consecutive non-burn launches on one drum have consecutive numbers and do not change the other drum's sequence. |
| FR-019 | Should | The user shall be able to record a burn launch. | A burn is stored as a launch event without allocating a new numbered launch. |
| FR-020 | Must | A cable check shall be signed before the application permits launches to be recorded for the day. | Launch attempts before a same-day cable check receive HTTP 400; after the check, launch controls are enabled. |
| FR-021 | Must | Launches shall be rejected after the day has been finished. | A launch after a same-day `finish_day` record receives HTTP 400, an inspection with corrections receives HTTP 409, and neither alters data. |
| FR-022 | Should | The user shall be able to undo the most recent launch on a selected drum until the day is finished. | The launch is deleted after authorization and the client removes it from the displayed history. Undoing a launch that is no longer the drum's latest today, or after the day is finished, receives HTTP 409, deletes nothing, and the client reloads the day. |
| FR-023 | Must | Launch history shall be retrievable by winch and calendar day in chronological record order. | The response contains only records for the requested winch and half-open day interval. |
| FR-024 | Must | Launch creation, deletion, and correction shall be authorized against the authenticated principal and selected winch. | Cross-squadron or unauthorized-winch operations receive HTTP 403 and preserve existing records. |

### 1.5 Remarks, repairs, and finish-day workflow

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| FR-025 | Should | The user shall be able to add a free-text remark to a winch's day, either about the latest launch on a selected drum or about no launch. | A remark of 1 to 1,000 characters is saved with its day, time and author, and is listed with the day's other remarks, also after a reload. The API rejects empty text with HTTP 422, a launch that is not one of today's on that winch with HTTP 404, and any remark before the inspection or after the finish with HTTP 409. Undoing a launch deletes its remarks and no others. Sending a remark again after a lost reply does not save it twice, and a failure is shown even when the pop-up is closed or the screen has changed. |
| FR-026 | Should | The user shall be able to record a repair on a winch's day, either about the latest launch on a selected drum or about no launch, and say whether they were its worker, its supervisor or neither. | A repair of 1 to 1,000 characters is saved with its day, time and author, apart from the remarks, and is listed with the day's other repairs and who has signed. Being the worker or the supervisor counts as that person's signature. Undoing a launch keeps its repairs, signed or not, without a launch. The app chooses none of the three for them. Sending a repair again after a lost reply does not save it twice, and a failure is shown even when the pop-up is closed. |
| FR-027 | Must | A repair shall need two signatures, from a worker and a supervisor who are different people in the winch's squadron, each given from their own account. | The API rejects empty text with HTTP 422, a launch that is not one of today's on that winch with HTTP 404, and any repair before the inspection or after the finish with HTTP 409. The same person signing as both gets HTTP 400, and anyone outside the winch's squadron gets HTTP 403. A repair can be deleted only by the person who added it, and anyone else gets HTTP 403. Once someone else has signed it, the person who added it cannot delete it either, and gets HTTP 409. The app cannot collect the other signatures until #185 and #186. |
| FR-028 | Should | The UI shall prevent ordinary remarks from being entered through the repair workflow and direct repair-like text to the repair workflow. | A remark beginning with “repair” is rejected by the remarks form with a message that names the Repairs button. |
| FR-029 | Must | The operator shall be able to finish the day by recording a stop-hours reading greater than the DI hours reading. | The finish action is disabled unless the value is numeric and strictly greater than DI hours. The API makes the same check and answers HTTP 400. |
| FR-030 | Must | Finishing the day shall create a `finish_day` record and transition the selected winch to a closed/day-finished state. | The day-finished state is restored on reload and further launches/corrections are rejected. |

### 1.6 Retrieval, status, and export

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| FR-031 | Must | The API shall expose winch details and squadron winch lists/statuses. | Authorized requests return winch identity/registration and one status per available winch. |
| FR-032 | Must | Winch status shall distinguish default, DI complete, in use, and day finished based on that day's logs. | Status precedence is `day_finished`, then `in_use`, then `di_complete`, then `default`. |
| FR-033 | Should | The user shall be able to retrieve everything the selected winch's screen needs for today, including the current stage, brought-forward data, sign-on, launches, and cable-check state. | One response contains all of it, and the API decides the day and the stage. |
| FR-034 | Should | The user shall be able to export the selected day's log as an Excel workbook. | The downloaded workbook contains winch/squadron/date, brought-forward totals, DI/finish/cable-check identities, launches, operators, remarks, repairs, and supervisor data. A remark about a launch is on that launch's row. One about no launch is labelled "General", on the row of the launch just before it, or on the first row. Repairs and supervisor data are on hold until #187, and are empty until then. |
| FR-035 | Must | Exported cable-check identity shall come from the cable-check day-log record, not the finish-day submitter. | A fixture with different finish-day and cable-check operators exports the cable-check operator in the cable-check cells. |
| FR-036 | Should | Export shall support the available workbook sheets for days exceeding the first sheet's launch capacity. | Launches are placed in the correct sheet/row layout up to the available template capacity, with continuation totals carried forward. |
| FR-037 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| FR-038 | Must | A shared device shall support different authorized people signing on throughout the day without exposing one person's session to another. | Switching operator context requires authentication/authorization and saved records retain their original operator identity. |
| FR-039 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| FR-040 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| FR-041 | Should | The system shall provide authorized administration of operators, winches, launches, and day logs for operators, instructors, examiners, and administrators. | Role-based screens and API operations allow permitted CRUD/administrative actions and reject unauthorized role/resource combinations. |
| FR-042 | Must | Administrative changes to operational records shall be auditable. | Each change records actor, time, affected resource, action, and before/after or reason data sufficient for investigation. |
| FR-063 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| FR-064 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| FR-065 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| FR-043 | Must | The system shall retrieve and cache each authenticated operator's STARS qualification and currency states. | An `operator_qualifications` record stores `c005_operator`, `e004_instructor`, `c003_examiner`, and `rolling_currency`; `GET /operators/me/qualifications` exposes the cached states and `POST /operators/me/qualifications/refresh` refreshes them. States include green, amber, blue, red, and nil. |
| FR-044 | Must | STARS qualification gates shall be enforced server-side for Daily Inspection, sign-on, and launch operations. | Requests from users without the required valid qualification are rejected regardless of client behaviour. |
| FR-045 | Must | C005 green or amber status shall be required for solo Daily Inspection. | A solo DI is permitted only for a user with a valid C005 state; the denial is explicit and auditable. |
| FR-046 | Must | Valid E004/C003 green or amber status shall control sign-on with a trainee. | Sign-on and trainee assignment enforce the applicable instructor/examiner qualification rule. |
| FR-047 | Must | The frontend shall display qualification status and clearly explain blocked STARS-gated actions. | A Stars Status Graphic shows active normal, teacher, and examiner qualifications using the issue-defined tractor, graduation-cap, and monocle indicators; unavailable actions have an actionable explanation. |
| FR-048 | Must | A toolkit check shall be formally signed after sign-on and again after each repair requiring a new check. | The sign-on control changes to a toolkit-check action, the sign-off records user/time/context, and duplicate sign-offs are rejected. |
| FR-049 | Must | The system shall prevent operations that require a toolkit check until the check has been signed. | The pending-check state is enforced in both UI and API and is restored after reload. |
| FR-050 | Must | All toolkit checks shall be included in exported operational logs using a defined day-log type or equivalent record. | Export contains every toolkit-check sign-off with the correct operator, timestamp, and context. |
| FR-051 | Must | A repair requiring authorization shall create a pending supervisor-approval task. | The task is visible to an authorized supervisor and has pending, approved, and rejected states. |
| FR-052 | Must | Only an authenticated supervisor or explicitly authorized role shall approve or reject a repair. | Unauthorized UI and API approval attempts are rejected and do not change repair state. Until #130, anyone in the winch's squadron except the repair's worker may sign as its supervisor, because EAGLE does not know who is one. There is no reject: a signer who disagrees does not sign, and the person who added the repair can delete it while nobody else has signed it. |
| FR-053 | Must | Repair approval shall record the approving identity, timestamp, decision, and any reason. | The repair holds the service number and time of each signature, and the first one given for a role is never replaced. A signature is an approval, so there is no other decision or reason to record. |
| FR-054 | Must | The system shall prevent day completion while required repair approvals remain pending. | The API answers a finish with HTTP 409 until every repair of that day is signed by both people or deleted, even if one is added at the same moment. |
| FR-055 | Should | The system shall provide anonymous trainee-information logs for progression, observations, milestones, and development areas. | Authorized users can create multiple entries without naming or exposing the trainee through the normal workflow. |
| FR-056 | Must | Anonymous trainee-information logs shall not be linkable to a named trainee through the standard UI or ordinary API response. | Privacy tests cannot recover a trainee identity from anonymous records or list/detail responses. |
| FR-057 | Must | Trainee-information logs shall enforce role-based access and audit updates. | Permissions distinguish operators, instructors, and examiners as defined by the role matrix, and changes are auditable. |
| FR-058 | Must | Normal operators shall not independently perform sign-on actions that require instructor/examiner authorization. | Restricted sign-on requests are rejected server-side and the UI gives clear feedback. |
| FR-059 | Must | Instructors and examiners shall be able to add or assign trainees where authorized. | Valid instructor/examiner actions succeed; trainee and ordinary-operator equivalents are rejected. |
| FR-060 | Must | Trainees shall not sign onto a winch independently. | A trainee-only principal cannot create a permitted sign-on through UI or direct API access. |
| FR-061 | Must | Mixed-role users shall receive the union of explicitly granted permissions without bypassing server-side role checks. | Permission decisions are deterministic and covered by a role/action matrix. |
| FR-062 | Must | Hours data shall have a documented domain meaning and may only be recorded against the operation types to which it applies. | Schema, validation, migration, export, and reporting tests reject irrelevant hours values and preserve historical meaning. |

## 2. Safety, security, and data-integrity requirements

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| SR-001 | Must | Every operational API route shall require a bearer token and validate signature, issuer, audience, expiry, and required claims. | Missing, malformed, expired, unknown-issuer, invalid-audience, and invalid-signature tokens are rejected with 401; unavailable provider configuration/keys is reported as 503. |
| SR-002 | Must | A principal shall not read or mutate another squadron's winches, operators, day logs, launches, or exports. | Negative authorization tests cover every resource family and return 403 without leakage. |
| SR-003 | Must | Day-log and launch records shall reference existing squadron, winch, and operator entities. | Firestore has no foreign keys, so the API checks that the squadron, winch and operators exist, in the same transaction as the save. It refuses orphan and cross-squadron records. |
| SR-004 | Must | Launch numbering shall remain consistent under concurrent writes to the same winch and drum. | Concurrent creation tests do not produce duplicate numbered launches for one winch/drum. |
| SR-005 | Must | Mutating operations shall be atomic. | If a correction set or associated validation fails, no incomplete mutation is committed. |
| SR-006 | Must | A finished day shall be immutable with respect to new launches and corrections. | Rejected post-finish requests leave the database and client state unchanged. |
| SR-007 | Must | Production API documentation endpoints shall not be exposed when production mode is enabled. | `/docs`, `/redoc`, and `/openapi.json` are unavailable in production configuration. |
| SR-008 | Should | Database outages shall produce an explicit retryable response rather than a success-shaped response. | A database that is unreachable, too slow or too busy produces HTTP 503 and `Retry-After: 5`. |
| SR-009 | Must | Timestamps written by the API shall be UTC-aware and date filtering shall use a consistent start-inclusive/end-exclusive interval. | Boundary fixtures at midnight and the next midnight are classified into exactly one day. |
| SR-010 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| SR-011 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| SR-012 | Must | The system shall enforce least privilege for operator, instructor, examiner, and administrator roles. | A role/resource/action authorization matrix is implemented and tested for both positive and negative cases. |
| SR-013 | Must | Operational and security audit records shall be retained, protected from ordinary user alteration, and searchable by authorized personnel. | Retention, access, export, and tamper-resistance tests pass under the approved UK GDPR and MOD JSP policy baseline. |
| SR-014 | Must | The system shall protect personal, operational, and defence-sensitive information in transit, at rest, in logs, exports, backups, and error messages in accordance with UK GDPR and applicable MOD JSP controls. | Security and privacy review finds approved encryption/configuration, access controls, retention/deletion handling, and no secret, token, or unnecessary sensitive-data disclosure. |
| SR-015 | Must | The system shall fail safely when connectivity, identity, or storage dependencies are unavailable. | The user sees an explicit state and no false success is shown. |
| SR-016 | Must | After the database becomes reachable again following an outage, the API shall serve requests successfully within 30 seconds without restarting the service (Q-022). | In a fault-injection test that makes the database unavailable and then restores it, requests during the outage receive the SR-008 response, and the first successful request after restoration occurs within 30 seconds with no service restart. |

## 3. Measurable quality requirements

These targets are proposed test or evaluation criteria for the coursework. They
are deliberately measurable; where current evidence does not meet a target,
the gap belongs in the limitations section rather than being hidden.

| ID | Priority | Quality attribute and target | Measurement |
|---|---|---|---|
| QR-001 | Must | Functional correctness: all Must functional and safety requirements shall have at least one passing automated test and one negative/edge test where applicable. | Requirements-to-test traceability review and test report. |
| QR-002 | Must | Regression coverage: the backend and frontend test suites shall each pass with at least 80% line coverage, measured separately (Q-009). | Backend: `cd backend && coverage run -m pytest && coverage report -m --fail-under=80`. Frontend: `npx vitest run --coverage` with an 80% line-coverage threshold. |
| QR-003 | Must | Frontend regression: type checking, linting, and all frontend tests shall pass. | `npx tsc -b`, `npx oxlint -c .oxlintrc.json`, and `npx vitest run --coverage`. |
| QR-004 | — | Retired 2026-11-30: superseded by QR-016 (decision Q-021). The ID is kept so it is not reused. | — |
| QR-005 | Should | Export responsiveness: a normal one-day export of up to 35 launches shall complete within 5 seconds at the 95th percentile. | Timed browser/integration export test. |
| QR-006 | Must | Data integrity: no test run shall leave duplicate launch numbers for a winch/drum or records outside the requested squadron. | Database invariant queries after unit, integration, and concurrency tests. |
| QR-007 | Must | Security isolation: 100% of cross-squadron authorization probes shall be rejected. | Parameterized authorization test matrix. |
| QR-008 | Should | Availability/error handling: simulated database and identity-provider failures shall produce explicit, documented errors in 100% of tested cases. | Fault-injection tests and UI error assertions. |
| QR-009 | Should | Usability: each core workflow can be completed with touch-accessible controls and visible validation/error feedback. Keyboard support is not required (Q-019, C-001). | Accessibility/manual review checklist plus component tests for disabled/invalid states. |
| QR-010 | Should | Portability: the client shall build and its automated tests shall run on the CI Node version; the backend shall run on the CI Python version. | Reproduction of both CI jobs from clean dependency installation. |
| QR-011 | Should | Maintainability: domain rules shall remain in backend domain modules/repositories and feature rules in frontend feature modules. | Review checklist and import/layering checks. |
| QR-012 | Could | Observability: failed API actions shall be diagnosable from structured server logs and client error messages without exposing tokens or sensitive claims. | Log inspection under representative failures and secret-redaction review. |
| QR-013 | — | Retired 2026-12-27: the app is online only (decision Q-028). The ID is kept so it is not reused. | — |
| QR-014 | Must | Mobile usability: the core workflow shall be usable on supported mobile browsers on iPhones and Android phones in portrait orientation without horizontal scrolling or inaccessible touch controls. Keyboard support is not a release requirement. | Browser/device matrix and representative workflow execution using touch interaction. |
| QR-015 | Must | Production change control: every pull request targeting the production branch shall have approval from at least one human reviewer before merge. | Repository branch-protection configuration and merge-history inspection. |
| QR-016 | Should | Responsiveness: local interactions should complete within 0.1 seconds where technically possible; normal online user actions should complete within 1 second at p95, user actions that call the external STARS API within 2 seconds at p95 (Q-021), with no operation blocking the user for more than 10 seconds without visible progress. | Record p50/p95 timings for launch, day-log, and export on representative mobile devices and network conditions. The thresholds use Nielsen Norman Group response-time guidance: [0.1 seconds feels instantaneous, 1 second preserves flow, and 10 seconds is the upper attention limit](https://www.nngroup.com/articles/response-times-3-important-limits/). |
| QR-017 | Should | Architecture documentation shall describe the current backend domains, frontend feature boundaries, state flow, transaction ownership, and key architectural decisions. | README, diagrams, ADRs, and boundary documentation exist, are linked, and match the implementation. |
| QR-018 | Should | Repository onboarding documentation shall enable a new contributor to locate backend domains, frontend features, tests, and local boundary checks without reading source code first. | A documented onboarding walkthrough is independently followed and reviewed. |
| QR-019 | Should | Architecture and module-boundary rules shall be enforced by automated or repeatable checks. | Import-linter/frontend boundary checks run successfully in CI or the documented local workflow. |

## 4. Constraints and external interfaces

| ID | Priority | Requirement | Acceptance condition |
|---|---|---|---|
| CR-001 | Must | The client shall use the repository's React, TypeScript, Vite, and MUI stack. | Production build completes without introducing a second UI/runtime framework. |
| CR-002 | Must | The backend shall expose the documented FastAPI REST interface and use Firestore's asynchronous client. | API contract tests pass and no repository makes a synchronous database call. |
| CR-003 | Must | Firestore shall be the database, and the test suite shall run on its local emulator. | Automated tests run on the emulator without a Google account, and the tests of clashing saves also pass on a real Firestore database. |
| CR-004 | Must | The API shall support CORS only for configured origins and the methods/headers required by the client. | Allowed origins succeed; unconfigured origins are not granted credentials. |
| CR-005 | Should | The Excel export shall remain compatible with the supplied `winch_log.xltx` template structure. | Workbook generation preserves required sheet/cell layout and opens as a valid workbook. |
| CR-006 | Must | Environment-specific credentials and database settings shall be supplied through environment configuration, not committed source literals. | Clean configuration review finds no required secret embedded in application code. |
| CR-007 | Must | The deployment shall configure authentication only through Clerk (`CLERK_*` on the backend; the Clerk publishable key and `VITE_CLERK_JWT_TEMPLATE` on the frontend). Microsoft sign-in shall be enabled as a Clerk connection, not as a separate integration. | Production configuration contains no identity-provider settings other than Clerk's, and the Clerk dashboard shows the Microsoft connection enabled with restricted sign-up. |
| CR-008 | Must | The final deployment shall support the agreed mobile browser/device matrix. | Clean-install/device tests pass for every approved matrix entry. |

## 5. Out of scope

The following are not currently requirements of this system under test:

- automated physical winch control or telemetry;
- replacement of the external identity providers;
- editing or deleting historical day logs other than the supported launch undo;
- administrative CRUD for squadron master records;
- native mobile applications, unless a later decision requires a packaged app
  rather than a mobile web deployment.