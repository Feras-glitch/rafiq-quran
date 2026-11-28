import pathlib, subprocess, sys, tempfile, unittest

class SigningGateTests(unittest.TestCase):
    def test_missing_key_cannot_silently_create_an_incompatible_update(self):
        root = pathlib.Path(__file__).resolve().parent.parent
        with tempfile.TemporaryDirectory() as folder:
            tmp = pathlib.Path(folder)
            key = tmp / 'absent.p12'
            output = tmp / 'app.apk'
            result = subprocess.run([sys.executable, str(root/'scripts/build_android.py'), '--sdk-root', str(tmp/'sdk'), '--ecj', str(tmp/'ecj.jar'), '--keystore', str(key), '--output', str(output)], capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('Signing key is missing', result.stderr)
            self.assertFalse(key.exists())
            self.assertFalse(output.exists())
