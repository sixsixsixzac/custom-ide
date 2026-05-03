const { spawn } = require('child_process');
const path = require('path');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const electronPath = require('electron');
const child = spawn(electronPath, ['.'], { env, stdio: 'inherit', cwd: path.join(__dirname, '..') });
child.on('close', code => process.exit(code ?? 0));
