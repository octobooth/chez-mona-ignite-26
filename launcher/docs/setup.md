# Set up a booth laptop

**Windows:** Follow this page for the complete cooking-station or fridge setup. **macOS:** Follow [Set up on macOS](setup-macos.md) for a local preview and SDK setup; USB printing and automatic VS Code window cleanup require Windows.

Use Windows 10/11 and PowerShell 5.1 or later, signed into the Windows account that will run the booth. Every laptop gets the same setup, so it can run as a cooking station or a fridge. Internet access and permission to install software are required. Approve installer elevation prompts when Windows asks; do not use a different Windows account.

## Prepare GitHub access

This repository is private. The one-liner uses GitHub CLI to download the script with your existing login; an anonymous download URL will not work.

1. **Person:** If GitHub CLI is not installed, run:

   ```powershell
   winget install --exact --id GitHub.cli --source winget --accept-package-agreements --accept-source-agreements
   ```

   If Windows cannot find `winget`, update **App Installer** in Microsoft Store. After installation, close and reopen PowerShell.

2. **Person:** Check the active account:

   ```powershell
   gh auth status --active --hostname github.com
   ```

   If not signed in, run:

   ```powershell
   gh auth login --web --git-protocol https --hostname github.com
   ```

   Use the laptop's assigned booth account and confirm that account in the browser before approving OAuth, SSO, or two-factor authentication. To select an already saved account, use `gh auth switch --hostname github.com --user BOOTH_ACCOUNT`, replacing `BOOTH_ACCOUNT` with its login. The account needs read access to [this private repository](https://github.com/octobooth/chez-mona-ignite-26).

3. Check repository access:

   ```powershell
   gh api repos/octobooth/chez-mona-ignite-26 --jq .full_name
   ```

   A login alone does not prove repository access. Resolve a 403/404 with the repository owner before continuing. Do not add the unrelated demo scopes from [machine-setup](https://github.com/octobooth/machine-setup/blob/main/docs/setup-reference.md#github-cli-login).

## Run setup

Paste this single line into PowerShell:

```powershell
& { $source = gh api 'repos/octobooth/chez-mona-ignite-26/contents/setup.ps1?ref=main' -H 'Accept: application/vnd.github.raw+json'; if ($LASTEXITCODE -ne 0) { throw 'Could not download Chez Mona setup. Check GitHub CLI login and repository access.' }; & ([scriptblock]::Create(($source -join "`n"))) }
```

The command executes the current [`setup.ps1`](../../setup.ps1) from `main`. Review it before running. Setup installs missing Git, uv and VS Code, installs the Copilot Chat extension, and clones the repo into `chez-mona-ignite-26` on the Windows Desktop. GitHub CLI is also installed if you run a local copy of the script without it. A new clone configures Git to use GitHub CLI credentials for GitHub.com.

Setup installs the launcher packages from its lockfile, downloads the Fried Chicken sample's packages and its pinned SDK runtime, and checks the SDK's authentication status without sending a model request. uv manages the required Python version. Existing tool installations, package-feed settings, proxy/certificate configuration and stored sign-ins are reused; setup does not change feeds, tokens, editor preferences, or the permanent PowerShell execution policy.

An existing Chez Mona checkout is reused without pulling, changing branches or discarding work, including checkouts using the former `madebygps` remote. To update it, review local changes first, then use your normal Git update process. Setup stops at the first failure; fix the reported error and rerun. A restart-required installer result means restart Windows before rerunning, not that the laptop is ready.

For a local checkout or another destination, run the script from the repo root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1 -RepoPath "$PWD"
```

`-RepoPath` can also name a new destination. Execution-policy bypass applies only to that PowerShell process; if your organization blocks it, ask device support rather than changing managed policy.

## Authentication

The local station/fridge server itself has no GitHub authentication. Its lab experiences use separate sign-ins:

| Surface | What to sign in to and verify |
|---|---|
| GitHub CLI | The booth account with read access to this private repo. Setup reuses the active account; `gh auth status --active --hostname github.com` shows it. |
| Edge | **Person:** Open [GitHub.com](https://github.com) and sign in as the booth account. Check access to the GitHub links used by Soup and Dip. CLI login does not sign the browser in. |
| VS Code | **Person:** Sign in to GitHub Copilot Chat as the booth account and send a short prompt. Installing the extension is not authentication or proof of Copilot entitlement. |
| GitHub Copilot app | **Person:** Install the booth-approved app, sign in as the booth account, and verify the Fusilli model controls in [Check a new laptop](run-booth.md#check-a-new-laptop). Browser, CLI and VS Code logins do not establish this sign-in. |
| Fried Chicken SDK | Setup uses the same default `CopilotClient()` as the sample and reports its account and authentication method. Compare the reported account with the booth account. Then run the sample below to verify a real model request. An authenticated status alone does not prove model access. |

The sample pins SDK 1.0.28. Its [authentication priority](https://github.com/github/copilot-sdk/blob/v1.0.28/docs/auth/authenticate.md#authentication-priority) includes token overrides, then stored Copilot CLI OAuth credentials, then GitHub CLI credentials. A successful `gh auth login` can provide the fallback, but cannot prove which account the SDK actually selected. Downloading the runtime does not sign in. Do not assume the Copilot app or VS Code shares the SDK's credential store.

For normal booth setup, leave `GH_TOKEN`, `GITHUB_TOKEN`, `COPILOT_GITHUB_TOKEN` and `GITHUB_COPILOT_API_TOKEN` unset. Setup stops if any is present rather than silently using another identity or deleting credentials. Remove unintended overrides from the booth user's environment yourself and reopen the terminal/apps; never paste token values into commands, tickets or this repo. If the SDK reports another account, correct its stored Copilot CLI login using the [SDK sign-in instructions](https://github.com/github/copilot-sdk/blob/v1.0.28/docs/auth/authenticate.md#github-signed-in-user), or remove that unintended CLI login so the booth's GitHub CLI credentials can be used, then rerun setup. Setup does not switch or log out existing accounts.

**Person:** From the repo root, run the sample as the booth user. It sends a Copilot model request and may consume usage:

```powershell
cd copilot-sdk
uv run main.py
```

To recheck credentials without a model request, run `uv run check_auth.py` from `copilot-sdk`.

The result should include the menu tool call and an answer recommending a vegetarian option. If it fails, check the SDK account, Copilot entitlement/organization policy, network access and the error shown. Do not declare Fried Chicken ready until this succeeds.

## Finish at the laptop

1. **Person:** Complete the sign-ins above. Close every existing PowerShell window, VS Code and the Copilot app, then reopen them so they see installed tools.
2. **Person:** Open VS Code once, close the **Release Notes** tab, then close VS Code.
3. **Person:** Pin the Copilot app to the taskbar.
4. **Person:** Connect the receipt printer by USB, load paper and turn it on. Connect no other USB printer. Setup does not install or change printer drivers.
5. **Person:** [Start the laptop and check it](run-booth.md#check-a-new-laptop), including camera permission, a printed ticket/receipt and the complete guest flow. Automated setup does not verify hardware or these interactive steps.
