// All values below are fabricated, non-operational fixtures. Never test live credentials.
export const SOURCE_DEMOS = [
  { id: 'python-demo', label: 'Python · mixed findings', files: [{ name: 'demo_config.py', language: 'Python', content:
    '# Synthetic demonstration only. No live credentials.\n'
    + 'import os\n\n'
    + 'API_KEY = "' + 'sk-proj-' + 'SYNTHETIC_DEMO_1234567890ABCDE' + '"\n'
    + 'password = "PgDemo!47NeverLive"\n'
    + 'DATABASE_URL = "postgresql://demo:PgDemoDb!47@localhost:5432/demo"\n'
    + 'runtime_token = os.getenv("SERVICE_TOKEN")\n' }] },
  { id: 'web-demo', label: 'JavaScript · authentication', files: [{ name: 'demo_client.ts', language: 'TypeScript', content:
    '// Synthetic demonstration only; these tokens cannot authenticate.\n'
    + 'const accessToken: string = "' + 'ghp_' + 'SYNTHETICDEMO1234567890ABCDEFGHIJK' + '";\n'
    + 'const options = { headers: { Authorization: "Bearer PgDemoToken1234567890NeverLive" } };\n'
    + 'const runtimeKey = process.env.API_KEY;\n' }] },
  { id: 'config-demo', label: 'ENV + YAML · configuration', files: [
    { name: '.env.demo', language: 'ENV', content: '# Synthetic, non-operational fixtures\nDB_PASSWORD=PgDemoDatabase!47\nAPI_KEY=${INJECTED_KEY}\n' },
    { name: 'demo_config.yaml', language: 'YAML', content: '# Synthetic, non-operational fixture\nservice:\n  client_secret: PgDemoClientSecret123456789\n  public_url: https://example.invalid\n' },
  ] },
  { id: 'private-demo', label: 'JSON · private-key marker', files: [{ name: 'demo_keys.json', language: 'JSON', content:
    '{\n  "note": "Synthetic marker fixture; the body is NOT a valid private key",\n'
    + '  "private_key": "-----BEGIN PRIVATE KEY-----\\n'
    + 'VGhpcyBpcyBhIHN5bnRoZXRpYyBkZW1vLCBub3QgYSByZWFsIGtleS4=\\n'
    + '-----END PRIVATE KEY-----"\n}\n' }] },
  { id: 'clean-demo', label: 'Python · runtime configuration', files: [{ name: 'runtime_config.py', language: 'Python', content:
    '# No supported credential rule matches this synthetic fixture.\n'
    + 'import os\n\nAPI_KEY = os.getenv("SERVICE_API_KEY")\npassword = os.environ["DATABASE_PASSWORD"]\n'
    + 'PUBLIC_URL = "https://example.invalid"\n' }] },
  { id: 'password-regression-demo', label: 'Python · hardcoded password regressions', files: [{ name: 'password_cases.py', language: 'Python', content:
    '# Fabricated regression cases only; do not deploy these defaults.\n'
    + 'config = {}\npassword = "password"\n'
    + 'config["password"] = "PgDemoMapping82!"\n'
    + 'if password == "PgDemoCompare82!":\n    print("synthetic example")\n'
    + 'password_label = "Enter your password"\n' }] },
];
