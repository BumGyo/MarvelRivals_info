#!/usr/bin/env node
// Update cache versions independently for each static asset.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.join(__dirname, '..');
const file = p => path.join(root, p);
const read = p => fs.readFileSync(file(p), 'utf8').replace(/\r\n/g, '\n');
const digest = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
const version = p => digest(read(p));
function write(p, text) {
  if (!fs.existsSync(file(p)) || read(p) !== text) fs.writeFileSync(file(p), text);
}

function build() {
  let html = read('index.html').replace(/(src|href)="((?:js\/[\w-]+\.js|app\.js|styles\.css))(?:\?v=\w+)?"/g,
    (_, attr, src) => attr + '="' + src + '?v=' + version(src) + '"');
  for (const name of ['heroes','i18n','translations']) {
    const attr = 'data-' + name + '=';
    if (!html.includes(attr)) throw Error('Missing ' + attr);
    html = html.replace(new RegExp(attr + '"[^"]*"'), attr + '"' + version('data/' + name + '.json') + '"');
  }
  write('index.html', html);
  console.log('Updated static asset versions.');
}
if (require.main === module) build();
module.exports = { digest };
