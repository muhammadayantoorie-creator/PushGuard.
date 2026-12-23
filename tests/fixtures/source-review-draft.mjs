// Hand-authored synthetic evaluation draft. No cases have independent approval.
const randomPart = (index, length) => {
  let state = index + 197;
  let value = '';
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    value += alphabet[(state >>> 12) % alphabet.length];
  }
  return value;
};

const templates = {
  validation: [
    ['py-default', 'py', 'Password', n => `Draft!Py${n}x7`, v => `def client(password="${v}"): return None`],
    ['typed-client', 'ts', 'API key', n => `DraftClient${randomPart(n, 19)}`, v => `const oauthClientSecret: string = "${v}";`],
    ['auth-header', 'js', 'Authentication token', n => `DraftHeader${randomPart(n + 700, 27)}`, v => `const h = {"Authorization": "Bearer ${v}"};`],
    ['mongo-uri', 'yaml', 'Database credential', n => `mongodb://draft:${randomPart(n + 800, 14)}@example.invalid/db`, v => `dsn: "${v}"`],
    ['stripe-test', 'json', 'API key', n => `sk_test_${randomPart(n + 900, 24)}`, v => JSON.stringify({ service: v })],
    ['java-char-init', 'java', 'Password', n => `'d','r','a','f','t','${n}'`, v => `char[] dbPassphrase; char[] password = {${v}};`],
    ['env-runtime', 'env', null, n => `DRAFT_SERVICE_${n}_TOKEN`, v => `API_KEY=\${${v}}`],
    ['python-ui', 'py', null, n => `Help text for section ${n}`, v => `password_hint = "${v}"`],
    ['lexical-token', 'js', null, n => `syntax_identifier_label_${n}`, v => `let token = "${v}"; emitToken(token);`],
    ['public-json', 'json', null, n => `https://example.invalid/v${n}/public`, v => JSON.stringify({ url: v })],
    ['public-id', 'ts', null, n => `draft_public_${randomPart(n + 1900, 24)}`, v => `const deploymentId = "${v}";`],
    ['partition-ini', 'ini', null, n => `display_policy_${n}_configuration`, v => `session_policy = "${v}"`],
  ],
  challenge: [
    ['go-env-literal', 'go', 'Password', n => `GoDraft-${n}-Cedar!`, v => `var password = "${v}"`],
    ['rust-oauth', 'rs', 'API key', n => `DraftOAuth${randomPart(n + 2200, 18)}`, v => `let client_secret = "${v}";`],
    ['hf-literal', 'toml', 'Authentication token', n => `hf_${randomPart(n + 2500, 34)}`, v => `model_auth = "${v}"`],
    ['postgres-ruby', 'rb', 'Database credential', n => `postgresql://preview:${randomPart(n + 2700, 14)}@example.invalid/example`, v => `dsn = "${v}"`],
    ['php-google-key', 'php', 'API key', n => `AIza${randomPart(n + 3000, 35)}`, v => `<?php $publicMapLookup = '${v}';`],
    ['csharp-static-concat', 'cs', 'Password', n => `DraftCs${n}" + "Suffix!`, v => `string Password = "${v}";`],
    ['pem-marker-fixture', 'pem', 'Private key', n => `-----BEGIN PRIVATE KEY-----\nSYNTHETIC_INVALID_KEY_MARKER_${n}\n-----END PRIVATE KEY-----`, v => v],
    ['xml-literal', 'xml', 'Password', n => `DraftXml-${n}-Password!`, v => `<config><password>${v}</password></config>`],
    ['php-environment', 'php', null, n => `DRAFT_PHP_${n}_PASSWORD`, v => `<?php $password = getenv('${v}');`],
    ['rust-ui', 'rs', null, n => `Password prompt example #${n}`, v => `let password_label = "${v}";`],
    ['ruby-runtime', 'rb', null, n => `DRAFT_RUBY_${n}_PASS`, v => `password = ENV.fetch("${v}")`],
    ['env-test-id', 'env', null, n => `draft_image_id_${randomPart(n + 3700, 20)}`, v => `IMAGE_DIGEST=${v}`],
    ['shell-path', 'sh', null, n => `/usr/local/draft/bin-${n}`, v => `export TOOL_PATH="${v}"`],
    ['go-route', 'go', null, n => `/local/types/render-${n}`, v => `var route = "${v}"`],
    ['cpp-kind', 'cpp', null, n => `draft::kind_${n}`, v => `const char* kind = "${v}";`],
    ['toml-visible', 'toml', null, n => `Ask before switching test ${n}`, v => `password_hint = "${v}"`],
  ],
};

export const SOURCE_REVIEW_DRAFT = Object.entries(templates).flatMap(([split, families]) =>
  families.flatMap(([family, extension, category, makeValue, makeSource]) =>
    Array.from({ length: 4 }, (_, i) => {
      const index = i + (split === 'validation' ? 1 : 5);
      const value = makeValue(index);
      const content = makeSource(value);
      const offset = content.indexOf(value);
      const before = content.slice(0, offset).split('\n');
      const id = `${family}-${index}`;
      return { id, name: `${id}.${extension}`, split, family, project: `synthetic-project-${family}`,
        content, expected: category ? [{ category, line: before.length, column: before.at(-1).length + 1,
          characterCount: value.length, start: offset, end: offset + value.length }] : [],
        provenance: { kind: 'synthetic', independentlyReviewed: false } };
    })));
