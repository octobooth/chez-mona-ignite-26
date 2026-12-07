# Chez Mona canvas

The native `octobooth-diner` canvas runs the [original launcher](../../../launcher/docs/how-it-works.md): its four recipes, menu, intro, lab steps, quiz and hints, cleanup checklist, receipt, and **Next guest** flow. It serves the original HTML, CSS, fonts, images, and [lab content](../../../launcher/content/labs.json) directly.

## Open

Open the **Octobooth diner** canvas in Copilot. It lands on **Choose a lab**. Reset and **Next guest** return to that chooser.

The launcher needs an existing Python 3.12+ environment with the dependencies in [`launcher/pyproject.toml`](../../../launcher/pyproject.toml). The extension uses the `python` open input, then `CHEZ_MONA_PYTHON`, then `launcher/.venv`, then Python on PATH. It does not install dependencies. Follow the [original laptop setup](../../../launcher/docs/setup.md) for a configured booth machine.

Optional open inputs are `station` (a short station name) and `python` (an existing interpreter). Local guest folders and counts are isolated under the Copilot data directory for this conversation and station. The original SDK starter and editor actions, local cleanup, and completion counts run in the original Python backend.

## Direct selection

The canvas uses direct dish selection only. It has no scanner, camera request, QR toggle, or fridge ticket route. After the quiz and cleanup, **Check, please!** displays the existing receipt and rank on screen, with **Next guest** available above it. No printer is needed, and canvas receipts have no QR code or scan caption. Receipt-rendering errors remain visible without claiming anything printed.

The standalone website retains its scan-first default, fridge tickets, and receipt QR codes.

## Copilot prompts

The four chat prompts in Fusion and Fried Chicken have **Send to Copilot** controls. Each sends the displayed catalog prompt to the conversation that opened this canvas. **Sent** means Copilot accepted the message; replies appear in that conversation. A failed send stays on the current lab step and displays an error. The optional `uv run main.py` sample remains a separate terminal command with a copy control. The standalone website keeps its original clipboard behavior.

## Original prerequisites

The Fried Chicken lab uses the original **Open in VS Code** action and requires VS Code. Optional sample execution still requires the SDK sample's dependencies and authentication; opening the canvas does not run it. Linked GitHub examples may require access or sign-in. The standalone booth's USB printing requires supported hardware and retains its printer-error handling. See the [booth guide](../../../launcher/docs/run-booth.md).

## Packaging

Keep the extension files together. A packaged copy includes `launcher/` and `copilot-sdk/` beside `extension.mjs`, preserving their relative layout and bundled licenses. A repository checkout uses those directories at the repository root. Do not bundle a virtual environment, guest folders, or station data.

The Soup reading example is an unchanged copy of the public [Tailspin Toys workflow](https://github.com/github-samples/tailspin-toys/blob/5cea2126c68a80d29f771ef14eb9e8cac0c91f65/.github/workflows/weekly-workshop-triage.md), distributed under its [MIT license](../../../launcher/content/examples/LICENSE). It lives in `launcher/content/examples/`, not `.github/workflows`, and is not executed by the diner.

## Checks

With an existing launcher Python environment selected:

```sh
node --test launcher/tests/test_app.cjs .github/extensions/octobooth-diner/tests/runtime.test.mjs
cd launcher
python -B -m unittest discover -s tests
```

Set `CHEZ_MONA_PYTHON` for the Node integration test when the environment is not `launcher/.venv` or Python on PATH. Tests use isolated local data; printer tests replace USB submission with a test double.
