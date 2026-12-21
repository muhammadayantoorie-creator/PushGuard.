// Frozen before the scanner fixes. All credentials are fabricated and unverified.
// Markers are annotations removed before scanning; offsets refer to actual source.
function sourceCase(id, name, annotated, note = '') {
  const normalized = annotated.replace(/\r\n?/g, '\n');
  const expected = [];
  let content = '', cursor = 0;
  const markers = /\[\[\[(Password|API key|Authentication token|Database credential|Private key):([\s\S]*?)\]\]\]/g;
  for (const match of normalized.matchAll(markers)) {
    content += normalized.slice(cursor, match.index);
    const startOffset = content.length;
    const before = content.split('\n');
    expected.push({ category: match[1], line: before.length, column: before.at(-1).length + 1,
      characterCount: match[2].length, startOffset, endOffset: startOffset + match[2].length });
    content += match[2]; cursor = match.index + match[0].length;
  }
  content += normalized.slice(cursor);
  return { id, name, content, expected, note };
}

// Development regressions: reproduced bugs used to guide the changes.
export const SOURCE_DEVELOPMENT = [
  sourceCase('weak-password-word','weak.py','password = "[[[Password:password]]]"'),
  sourceCase('weak-default-changeme','weak.py','password = "[[[Password:changeme]]]"'),
  sourceCase('weak-test-word','weak.py','password = "[[[Password:test]]]"'),
  sourceCase('mapping-python','settings.py','config["password"] = "[[[Password:PgNewMapping47!]]]"'),
  sourceCase('mapping-js','settings.js','settings["password"] = "[[[Password:PgNewMapping48!]]]";'),
  sourceCase('numeric-password','numeric.py','password = [[[Password:123456]]]'),
  sourceCase('newline-js','multiline.js','const password =\n  "[[[Password:PgNewMultiline47!]]]";'),
  sourceCase('newline-json','config.json','{ "password":\n  "[[[Password:PgNewJson47!]]]"\n}'),
  sourceCase('parenthesized-python','multiline.py','password = (\n  "[[[Password:PgNewParen47!]]]"\n)'),
  sourceCase('comparison-python','login.py','if password == "[[[Password:PgNewCompare47!]]]":\n    pass'),
  sourceCase('comparison-js','login.js','if (password === "[[[Password:PgNewCompare48!]]]") authorize();'),
  sourceCase('reverse-comparison','login.py','if "[[[Password:PgNewReverse47!]]]" == password:\n    pass'),
  sourceCase('java-equals','Login.java','if (password.equals("[[[Password:PgNewEquals47!]]]")) authorize();'),
  sourceCase('ui-label','form.py','password_label = "Enter your password"'),
  sourceCase('ui-message','form.js','const passwordMessage = "Passwords must have eight characters";'),
  sourceCase('ui-policy','form.ts','const passwordPolicy: string = "Use a long memorable phrase";'),
  sourceCase('runtime-reference','settings.py','password = os.getenv("PASSWORD")'),
  sourceCase('marked-placeholder','settings.json','{"password":"YOUR_PASSWORD"}'),
];

// Challenge probes were fixed before changes, not used as training data. This is
// a small engineering challenge set, not a statistically independent holdout.
export const SOURCE_CHALLENGE = [
  sourceCase('unseen-python-weak','challenge.py','def connect(password="[[[Password:secret]]]"): pass'),
  sourceCase('unseen-js-bracket','challenge.js','cfg["password"] = "[[[Password:PgChallengeA82!]]]";'),
  sourceCase('unseen-ts-compare','challenge.ts','if (accessToken === "[[[Authentication token:PgChallengeToken82NeverLive]]]") run();'),
  sourceCase('unseen-java-ignorecase','Challenge.java','if (dbPassword.equalsIgnoreCase("[[[Database credential:PgChallengeB82!]]]")) run();'),
  sourceCase('unseen-cpp-literal','challenge.cpp','const char* password = "[[[Password:PgChallengeC82!]]]";'),
  sourceCase('unseen-json-number','challenge.json','{"password": [[[Password:456789]]]}'),
  sourceCase('unseen-yaml-bare','challenge.yaml','db_password: [[[Database credential:PgChallengeD82!]]]'),
  sourceCase('unseen-env','challenge.env','export PASSWORD=[[[Password:PgChallengeE82!]]]'),
  sourceCase('unseen-unicode','unicode.py','password="[[[Password:PgChallenge_\u03bb82!]]]"'),
  sourceCase('unseen-bracket-runtime','challenge.py','cfg["password"] = os.environ["PASSWORD"]'),
  sourceCase('unseen-ui-hint','form.java','String passwordHint = "Enter the password for this form";'),
  sourceCase('unseen-length-policy','policy.py','password_length = "at least twelve characters"'),
  sourceCase('unseen-provider-token','client.js','const token = "[[[Authentication token:' + 'ghp_' + 'CHALLENGESYNTHETIC000000000000000' + ']]]";'),
  sourceCase('known-miss-concatenation','assembled.js','const password = "[[[Password:FirstSegment82!" + "SecondSegment83!]]]";', 'Dynamically assembled literals are not resolved.'),
  sourceCase('known-miss-alias','alias.py','p = "[[[Password:PgChallengeAlias82!]]]"\nlogin("demo", p)', 'An innocuous alias needs semantic dataflow analysis.'),
  sourceCase('known-miss-char-array','assembled.java','char[] password = {[[[Password:\'s\',\'y\',\'n\',\'8\',\'2\']]]};', 'Character-array assembly is not resolved.'),
  sourceCase('known-fp-parser-token','lexer.js','const token = "identifier_token_for_parser";\nparseSyntaxToken(token);', 'The word token can refer to non-authentication syntax tokens.'),
  sourceCase('benign-public-url','public.json','{"url":"https://example.invalid/docs","name":"demo"}'),
  sourceCase('benign-env-placeholder','challenge.env','PASSWORD=${INJECTED_PASSWORD}'),
  sourceCase('benign-empty','empty.py',''),
];
