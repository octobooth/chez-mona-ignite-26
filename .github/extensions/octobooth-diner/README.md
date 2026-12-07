# Octobooth diner canvas

The diner has exactly five dishes, with a shared catalog for attendee and staff-led paths: Copilot Fusion Fusilli, Microsoft Copilot SDK Fried Chicken, Agentic Alphabet Soup, Autofix Artichoke Dip, and GitHub Delivery Club Sandwich. Staff variations stay inside those dishes. Agentic Workflows and coding agent are separate mechanisms in Soup; stacked PRs are an optional Sandwich variation.

## Open

Use the Copilot app with this repository trusted and project extensions enabled. Ask it to reload extensions and open the **Octobooth diner** canvas (`octobooth-diner`) with a stable `station` such as `booth-1`. The default `preview` station opens the real menu without creating any environments. Opening the canvas never enables provisioning.

The worker requires Node.js 22.13 or newer with `node:sqlite`. Use a supported Node LTS release; the SDK itself is supplied by the app. No npm installation is required. The original [Chez Mona launcher](../../../launcher/) remains independent; machine setup, installed default launchers, QR printing, receipt printing, and fridge endpoints are not changed by this extension.

## Explore and practice

Select the single **Create environment** action on the main menu to start an attendee visit with a fresh workspace. This does not set up all five labs. During the visit, **Open dish** attaches only the resources that dish needs, once per recipe. Switch dishes and return freely; existing files and resources stay with the same attendee. Staff can choose a variation on the card first. **Read the guide** and QR scanning open instructions without provisioning, before or during a visit. There is no wizard or second confirmation. **Finish visit** retires every attached resource together; the next attendee receives a different workspace.

Fusilli offers **Try it in Copilot** prompts for routing exploration and a bounded coding task. **Run in Copilot** sends the displayed catalog exercise directly to the conversation that opened the native canvas. The response appears in that chat; a sent message is not a completed exercise. No copying, draft, external editor, or extra session is needed. A preview without an attached conversation reports that it must be reopened as a native canvas. Select Fusion in the app's model picker when available; using a different model does not demonstrate Fusion routing. Only actual app-provided routing information is evidence of which models handled a request.

Fried Chicken displays the real bundled Python starter read-only and includes that source in its Copilot walkthrough prompt. Artichoke Dip includes its fixed fictional audit-record source in its review prompt. Only designated catalog exercises can be sent, using the native SDK's `session.send({prompt})`; the guest page cannot choose a different conversation or submit arbitrary prompt text. A walkthrough does not execute an SDK agent or verify runtime behavior. Running the optional sample separately requires its [documented SDK prerequisites](../../../copilot-sdk/README.md) and may use Copilot credits. Installing dependencies and executing the sample are separate approvals, never side effects of browsing or running the walkthrough. The canvas does not launch an external editor.

## Event and station configuration

Fusion's chat exercises require no repository. Opening Fried Chicken during a visit attaches a local SDK starter copy without running it. Opening Artichoke Dip attaches the fixed [audit-record example](examples/dip/audit-record.mjs) and its [regression test](examples/dip/audit-record.test.mjs). These are distinct `sdk` and `dip-local` folders inside the visit workspace. Returning never recopies the starter or rejects the attendee's edits. The defensive example uses fictional data; no service is deployed and no live CodeQL or Autofix result is claimed.

Local labs work on an unconfigured or paused station without enabling its kitchen or changing its settings. An unconfigured station allows two retained recipe folders across visits, retained for eight days after creation; an empty visit container is not a prepared recipe resource. Configured stations keep their existing total resource budget and event retention. Exhausted capacity blocks new lab attachments, not chat exercises or browsing. Used work is never reissued, even after a new visit starts.

Remote hands-on dishes attach only an existing ready environment from the station's enabled configuration and positive reserve target. Dish entry does not run remote provisioning; normal authorized station preparation maintains reserves separately. Each visit attaches a given recipe only once. Missing account, owner, provisioner checkout, capacity, or readiness produces a specific error in that guide without erasing the visit or blocking other dishes. Guest requests never receive operator credentials or expand permissions, budgets, or provisioning scope.

For advanced station administration, staff can use the native `configure_event` action. Supply the actual event end, account, owner, existing provisioner checkout, per-recipe reserve counts, resource budget, readiness deadline, and QR choice. This action persists configuration with provisioning paused. The separate `set_kitchen_enabled` action starts actual creation and must only be used after approval for those resources and costs. Pausing prevents new jobs and withholds an assignment still being checked; it does not cancel a running preparation adapter.

```json
{
  "event": "example-event",
  "station": "booth-1",
  "eventEnd": "2026-12-01T18:00:00Z",
  "account": "YOUR-BOOTH-ACCOUNT",
  "owner": "YOUR-APPROVED-OWNER",
  "provisionerPath": "/absolute/path/to/repo-setup-scripts",
  "qrEnabled": false,
  "allowCodespaces": false,
  "reserve": {"sdk": 1},
  "maxResources": 4,
  "readinessMinutes": 30
}
```

These are illustrative values, not event policy or approved capacity. `reserve` supports `fusion`, `fusion-blank`, `sdk`, `soup`, `dip`, `dip-local`, `dip-agent`, `delivery`, and `delivery-stack`; omitted recipes have no reserve. `dip` consumes two repositories per environment; other recipes consume one repository or local exercise folder. The hard budget counts reserved, assigned, quarantined, and retired resources until deletion. Configure enough headroom for replenishment and retained attendee work. A reserve of one cannot guarantee availability through a burst or a long preparation. Size the reserve from measured arrival rates and preparation latency, and choose a budget explicitly.

Soup creates a Codespace in addition to the issue-to-PR setup. It requires `allowCodespaces: true` and the appropriate account entitlements. The inherited Agentic Workflow is an inspection-only example: its safe outputs target the shared source repository, so the diner disables that workflow in the newly generated repository and never dispatches it unchanged. A live Agentic Workflow exercise requires a separately adapted and validated workflow scoped to the guest repository. Security recipes can consume security and agent entitlements. Nothing automatically expands the budget, installs dependencies, changes accounts, or enables unavailable organization features.

## QR entry

`set_qr_experience` persists the event's `enabled` choice without disturbing running orders. When enabled, attendees can select **Scan my ticket** or select the same five dishes directly. The scanner uses Chez Mona's existing bundled [jsQR decoder](../../../launcher/static/vendor/jsQR.js) and its existing ticket contract: the QR payload is the dish ID (`fusilli`, `fried-chicken`, `soup`, `dip`, or `sandwich`). Existing tickets for the first four dishes work unchanged; a Sandwich ticket must contain `sandwich`. The original fridge's four-dish ticket menu remains unchanged.

When disabled, the scan entry is absent, any active camera stream is stopped, and direct selection never asks for camera permission. QR and **Read the guide** open the same non-provisioning guide. To attach a lab, start a visit and use **Open dish** from the menu. The setting does not disable receipt or ticket printing in the original launcher. No printer, camera, or fridge is required for the canvas.

## Provisioner integration

Use an existing, separately obtained checkout of [octobooth/repo-setup-scripts](https://github.com/octobooth/repo-setup-scripts). The extension verifies its `origin`, snapshots the current committed revision with `git archive`, and invokes its actual `create-repo.sh` or `create-repo.ps1` plus `config.json` and resources. Uncommitted checkout changes are not consumed. Each run records the provisioner revision; moving the checkout to another revision affects future preparations only. Git, tar, gh, and the adapter's own prerequisites must already be available on the extension's PATH.

The private per-order snapshot changes the generated name to include station and order ownership and disables local serving. Delivery basics selects the existing Booth Bingo template with `repo_only` plus Pages; the optional staff variation keeps the upstream stacked-PR workflow. The upstream checkout is never modified. The adapters run with `--no-clone`/`-NoClone` and `DEMO_NO_BROWSER=1`. The account returned by `gh api user` must equal the configured booth account; there is no silent token or account fallback.

Readiness is checked against GitHub, not the script's exit status: repository identity/default revision, expected PRs, submitted Copilot reviews at the PR head, current CodeQL and AI findings, successful Autofix generation, completed agent PRs and their checks, an available booth Codespace, the Agentic Workflow source for inspection, and a successful, responding Pages deployment as applicable. SDK preparation copies the bundled starter into a fresh private folder and hashes its contents. Assignment rechecks the recipe and compares its recorded evidence before releasing links. These integration contracts must be rehearsed against the chosen provisioner revision and real account before the event; no live provisioning is part of the isolated test suite.

The station will withhold unavailable or unsupported results rather than pretending they are usable. Examples include absent security entitlements, pending/draft agent work, or an unexpected API shape. Review `operator_status`, `operator.log`, and `worker.log`; failures never appear as an attendee dashboard, and genuine start errors tell the attendee to contact the host.

## Ownership and cleanup

State is stored outside the repository at `$COPILOT_HOME/octobooth-diner/<station>/` (or `~/.copilot/octobooth-diner/<station>/`). SQLite records visits, ownership, lifecycle, resources, readiness evidence, and errors. A leased single worker owns each station. One visit is active per station, with multiple recipe resources assigned exclusively to it. Its local workspace is `visits/<visit-id>/`. The worker and visit survive canvas closure and re-opening, including worker restart. Separate physical stations must use separate station IDs and booth accounts as appropriate. An earlier standalone order must be finished with **Finish earlier order** before starting a visit.

Used environments never become reserves again. **Finish visit** retires the whole visit and its attached resources together, then schedules fresh reserves within the existing budget. Retired work stays retained. Interrupted creation, assignment validation, or deletion is quarantined for operator review, never blindly retried. A resource whose creation cannot be confirmed requires manual reconciliation against that exact order's log, not account-wide cleanup.

`retire_order` removes an exact recorded environment from circulation. `teardown_order` additionally requires explicit review, separate authorization, and expiry of the retention deadline (seven days after event end). For remote resources it runs only an exact-event, exact-repository preview through a committed snapshot of the provisioner's [reviewed cleanup engine](https://github.com/octobooth/repo-setup-scripts#cleaning-up). The result includes eligibility, retained reasons, and the control repository's workflow link. It never passes `--execute`, deletes remote repositories/Codespaces, or dispatches a workflow. Even eligible resources stay retired and count against the budget; a preview is not deletion. Staff perform the established reviewed workflow separately, including reconciling its actual results and any retained Codespaces. Partial or unconfirmed external cleanup requires manual reconciliation; the diner does not free capacity based on a missing repository or a preview.

The cleanup control repository is `octobooth/repo-setup-scripts` for Octobooth and `OWNER/demo-cleanup` for a personal owner. Set `cleanupControlRepo` explicitly for other organizations. The provisioner checkout must include `scripts/event-cleanup.mjs`. The registry must associate exact repository IDs and names with the event, and its designated DevRel/DRI approval must satisfy the upstream post-retention review rules. Missing registry, permissions, or approval retains resources with an actionable result. The diner never registers event scope or grants its own approval.

For a local-only order, authorized teardown deletes only that recorded recipe folder after retention and review, including a recipe attached beneath a visit workspace. Sibling recipes, the visit container, loose attendee files, and other visits stay untouched. It does not touch the bundled source starter. No path resets or recycles attendee work. A shorter transient-attendee retention policy requires a separate product decision.

To stop a worker after pausing and waiting for in-flight work, inspect its exact PID in the private `endpoint.json` and terminate that PID. Do not use name-based process killing. Never publish this state directory, endpoint credentials, logs, or attendee work.

## Validation

Run `node --test .github/extensions/octobooth-diner/tests/*.test.mjs`. Tests use temporary isolated state and injected fake GitHub/adapter responses; the local SDK copy test uses the real bundled starter. No test creates or deletes live GitHub resources, installs software, or provisions Codespaces.

For a safe team walkthrough, open a new station ID, leave provisioning paused, and keep `qrEnabled: false`. All five guides and the adjacent-chat prompts work without environments. Start one visit, open Fusion, SDK, and the local defensive exercise, then return to them and verify your work remains. Soup and Sandwich report missing remote prerequisites without blocking the other dishes. Two visits using both local labs need an explicit budget of at least four retained recipe folders; the default budget covers one such visit. Enable QR only for an event that wants tickets; camera permission is requested only after selecting **Scan my ticket**. **Back to the menu** and closing the canvas preserve the visit. Use **Finish visit** once when that attendee is done. Staff can inspect visits and recipe orders through native actions. Never use a real booth station for rehearsals.

Before using remote labs at an event, rehearse the selected recipes with the approved booth account, provisioner revision, entitlements, budget and event registry. Isolated checks do not prove live agent completion, SDK execution, physical camera/printing behavior, or a Windows PowerShell run. The independent Python launcher requires its own [setup](../../../launcher/docs/setup.md); those dependencies are not needed to browse the canvas.

The canvas uses the existing Mona asset and fonts. Keep their [font license](../../../launcher/static/fonts/OFL.txt) and [jsQR license](../../../launcher/static/vendor/jsQR.LICENSE) with the original assets. Source attribution: [madebygps/chez-mona-ignite-26](https://github.com/madebygps/chez-mona-ignite-26).
