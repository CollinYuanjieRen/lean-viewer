// Build-time only. Temml 0.14.0, MIT. The live map uses native MathML.
const temml = require('./vendor/temml.cjs');
const { readFileSync } = require('node:fs');
const formulas = JSON.parse(readFileSync(0, 'utf8'));
const result = Object.fromEntries(formulas.map(tex => [tex,
  temml.renderToString(tex, {annotate:true, throwOnError:true, trust:false})
]));
process.stdout.write(JSON.stringify(result));
