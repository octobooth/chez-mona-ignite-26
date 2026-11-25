import asyncio
import contextlib
import io
from pathlib import Path
import runpy
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch


CHECK_AUTH = Path(__file__).resolve().parents[2] / "copilot-sdk" / "check_auth.py"


class SetupAuthTest(unittest.TestCase):
    def run_check(self, authenticated: bool, login: str | None) -> str:
        client = AsyncMock()
        client.__aenter__.return_value = client
        client.get_auth_status.return_value = SimpleNamespace(
            isAuthenticated=authenticated, login=login, authType="gh-cli"
        )
        module = ModuleType("copilot")
        module.CopilotClient = lambda: client
        with patch.dict("sys.modules", copilot=module):
            check = runpy.run_path(str(CHECK_AUTH))["main"]
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            asyncio.run(check())
        client.get_auth_status.assert_awaited_once()
        client.create_session.assert_not_called()
        client.__aexit__.assert_awaited_once()
        return output.getvalue()

    def test_reports_actual_sdk_identity_without_model_request(self):
        self.assertIn("SDK authenticated as: booth-user (method: gh-cli)",
                      self.run_check(True, "booth-user"))

    def test_unauthenticated_is_failure(self):
        with self.assertRaisesRegex(RuntimeError, "SDK is not authenticated"):
            self.run_check(False, None)

    def test_missing_identity_is_not_success(self):
        with self.assertRaisesRegex(RuntimeError, "did not report a user login"):
            self.run_check(True, None)

    def test_runtime_failure_is_not_swallowed(self):
        module = ModuleType("copilot")
        client = AsyncMock()
        client.__aenter__.side_effect = RuntimeError("runtime unavailable")
        module.CopilotClient = lambda: client
        with patch.dict("sys.modules", copilot=module):
            check = runpy.run_path(str(CHECK_AUTH))["main"]
        with self.assertRaisesRegex(RuntimeError, "runtime unavailable"):
            asyncio.run(check())


if __name__ == "__main__":
    unittest.main()
