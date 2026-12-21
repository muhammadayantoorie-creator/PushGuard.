// A small, explicit synthetic regression corpus, not a real-world accuracy benchmark.
const credential = 'PgFixture!47NeverLive';
const apiValue = 'PgFixtureApiKey1234567890';
const positive = (id, name, content, expected, language) => ({ id, name, content, expected, language });
const expected = (line, category) => ({ line, category });
export const SCANNER_CORPUS = [
  positive('python-password', 'config.py', `# synthetic\npassword = "${credential}"\n`, [expected(2, 'Password')]),
  positive('python-key', 'config.py', `API_KEY: str = '${apiValue}'\n`, [expected(1, 'API key')]),
  positive('python-benign', 'config.py', 'API_KEY = os.getenv("API_KEY")\npassword = os.environ["PASSWORD"]\n', []),
  positive('js-password', 'app.js', `const password = "${credential}";\n`, [expected(1, 'Password')]),
  positive('js-bearer', 'app.js', 'const headers = {Authorization: "Bearer PgFixtureToken1234567890"};\n', [expected(1, 'Authentication token')]),
  positive('js-benign', 'app.js', 'const apiKey = process.env.API_KEY;\nconst tokenizer = "ordinary tokenizer text";\n', []),
  positive('ts-key', 'app.ts', `const apiKey: string = '${apiValue}';\n`, [expected(1, 'API key')]),
  positive('ts-token', 'app.ts', 'const accessToken: string = "PgFixtureToken1234567890";\n', [expected(1, 'Authentication token')]),
  positive('ts-benign', 'app.ts', 'const token: string = process.env.TOKEN;\nconst tokenCount: number = 12;\n', []),
  positive('java-password', 'Config.java', `class Config { String password = "${credential}"; }\n`, [expected(1, 'Password')]),
  positive('java-key', 'Config.java', `private static final String API_KEY = "${apiValue}";\n`, [expected(1, 'API key')]),
  positive('java-benign', 'Config.java', 'String password = System.getenv("PASSWORD");\n', []),
  positive('cpp-password', 'config.cpp', `const char* password = "${credential}";\n`, [expected(1, 'Password')]),
  positive('cpp-key', 'config.hpp', `std::string api_key = "${apiValue}";\n`, [expected(1, 'API key')]),
  positive('cpp-benign', 'config.cpp', 'const char* password = std::getenv("PASSWORD");\n', []),
  positive('json-password', 'config.json', JSON.stringify({ password: credential }), [expected(1, 'Password')]),
  positive('json-key', 'config.json', JSON.stringify({ client_secret: apiValue }), [expected(1, 'API key')]),
  positive('json-benign', 'config.json', '{"password":"YOUR_PASSWORD","api_key":"<API_KEY>"}', []),
  positive('yaml-password', 'config.yaml', `# synthetic\ndatabase_password: ${credential}\n`, [expected(2, 'Database credential')]),
  positive('yaml-key', 'config.yml', `client_secret: ${apiValue} # synthetic\n`, [expected(1, 'API key')]),
  positive('yaml-benign', 'config.yml', 'password: ${PASSWORD}\napi_key: !Ref ApiKey\n', []),
  positive('env-password', '.env.local', `export DB_PASSWORD=${credential}\n`, [expected(1, 'Database credential')]),
  positive('env-key', 'service.env', `API_KEY=${apiValue}\n`, [expected(1, 'API key')]),
  positive('env-benign', '.env', 'PASSWORD=${PASSWORD}\nAPI_KEY=YOUR_API_KEY\n', []),
  positive('database-uri', 'config.py', 'url = "postgresql://demo:PgFixtureDb!47@localhost/demo"\n', [expected(1, 'Database credential')]),
  positive('pem-block', 'config.py', '# synthetic invalid key body\nkey = """-----BEGIN PRIVATE KEY-----\nVGhpcyBpcyBub3QgYSB2YWxpZCBrZXku\n-----END PRIVATE KEY-----"""\n', [expected(2, 'Private key')]),
  positive('provider-token', 'app.js', 'const token = "' + 'ghp_' + 'SYNTHETICFIXTURE1234567890ABCDEFGH' + '";\n', [expected(1, 'Authentication token')]),
  positive('crlf', 'config.py', `# synthetic\r\npassword = '${credential}'\r\n`, [expected(2, 'Password')]),
  positive('short-password', 'config.py', 'password = "z"\n', [expected(1, 'Password')]),
  positive('dynamic-template', 'app.js', 'const token = `${process.env.TOKEN}`;\nconst password = `${prefix}${suffix}`;\n', []),
  positive('public-url', 'config.json', '{"url":"https://example.invalid/docs","version":"1.2.3"}', []),
  positive('comment-secret', 'config.py', `# old password = "${credential}"\n`, [expected(1, 'Password')]),
];
