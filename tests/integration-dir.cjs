'use strict';
// Versioned output keeps the pre-integration evidence and galleries intact.
const path=require('node:path');
const version=require('../package.json').version;
module.exports=path.resolve(__dirname,'..','.build','integration'+version.replaceAll('.',''));
