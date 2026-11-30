#!/usr/bin/env node
/**
 * Doctor: is screen capture actually working on this PC?
 *
 *   npm run doctor
 *
 * Runs the real capture path outside the agent, writes every attempt to
 * ./doctor-captures/, and tells you which one produced a real desktop image.
 * Use the output to decide whether the problem is capture, streaming, or the
 * viewer — instead of guessing.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const outDir = path.join(process.cwd(), 'doctor-captures');
fs.mkdirSync(outDir, { recursive: true });

const c = {
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
};

function line() { console.log('────────────────────────────────────────────'); }

function main() {
  console.log('');
  line();
  console.log('   PC Remote - screen capture doctor');
  line();
  console.log('');
  console.log(`  Platform : ${process.platform} ${process.arch}`);
  console.log(`  Node     : ${process.versions.node}`);
  console.log(`  Session  : ${process.env.SESSIONNAME || '(none)'}`);
  console.log('');

  let screenshotDesktop;
  try {
    // Resolve from agent/node_modules so this works when run from the repo
    // root (the agent's deps live there, not at the top level).
    screenshotDesktop = require(path.join(__dirname, '..', 'agent', 'node_modules', 'screenshot-desktop'));
    const pkg = require(path.join(__dirname, '..', 'agent', 'node_modules', 'screenshot-desktop', 'package.json'));
    console.log(`  screenshot-desktop: ${pkg.version} ${c.green('found')}`);
  } catch (err) {
    console.log(`  screenshot-desktop: ${c.red('MISSING')} (${err.message})`);
    console.log('');
    console.log('  Fix:  cd agent && npm install screenshot-desktop');
    console.log('');
    return;
  }
  console.log('');

  // Are we on the interactive desktop? This is the single most common reason
  // for 'valid but black' captures on Windows.
  const { describeSession, sessionWarning } = require('../agent/src/win-session');
  describeSession().then((info) => {
    console.log(`  Window station : ${info.station || 'unknown'}  (session ${info.sessionId ?? '?'})`);
    const warn = sessionWarning(info);
    if (warn) {
      console.log('');
      console.log(c.red('  !! ' + warn.replace(/\n\s+/g, ' ')));
      console.log('');
      console.log('     This is the most common cause of black captures. Open the');
      console.log('     folder in File Explorer and double-click START.bat from your');
      console.log('     normal desktop, then run this doctor again from that window.');
      console.log('');
    } else if (info.interactive === true) {
      console.log(`  Interactive desktop : ${c.green('yes')}`);
    }
    console.log('');
    runCaptures(info);
  });

  function runCaptures(info) {
  // Which displays does the library see?
  let displays = [];
  try {
    displays = screenshotDesktop.listDisplays ? screenshotDesktop.listDisplays() : [];
  } catch (_) { /* older versions */ }
  if (!Array.isArray(displays)) displays = [];
  if (displays.length) {
    console.log('  Displays reported by the capture library:');
    displays.forEach((d, i) => {
      const name = d.name || d.id || `display ${i}`;
      const size = d.width && d.height ? `${d.width}x${d.height}` : 'unknown size';
      console.log(`    ${i}. ${name} ${c.dim(size)}`);
    });
  } else {
    console.log('  Displays reported by the capture library: (none / unsupported)');
  }
  console.log('');

  // Windows: what does Win32 say, and are we in an interactive session?
  if (process.platform === 'win32') {
    try {
      const ps = execSync(
        'powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; ' +
        '[System.Windows.Forms.Screen]::AllScreens | ForEach-Object { ' +
        "Write-Output ($_.DeviceName + ' ' + $_.Bounds.Width + 'x' + $_.Bounds.Height + ' primary=' + $_.Primary) }; " +
        "Write-Output ('SessionId=' + (Get-Process -Id $PID).SessionId)\"",
        { encoding: 'utf8', timeout: 15000 }
      ).trim();
      console.log('  Win32 screens:');
      ps.split('\n').forEach((l) => l.trim() && console.log('    ' + l.trim()));
    } catch (err) {
      console.log(`  Win32 screen query failed: ${err.message.split('\n')[0]}`);
    }
    console.log('');
  }

  // Try several capture variants.
  const attempts = [
    { label: 'png / default display', opts: { format: 'png' } },
    { label: 'png / display 0', opts: { format: 'png', screen: 0 } },
    { label: 'jpeg / default display', opts: { format: 'jpeg' } },
    { label: 'no options (library default)', opts: undefined },
  ];

  (async () => {
    let anyContent = false;
    process.on('uncaughtException', (err) => {
      console.log('');
      console.log(`  ${c.red('capture tool crashed:')} ${String(err.message).split('\n')[0]}`);
      console.log('  This platform has no usable display (headless shell / server).');
      console.log('');
      process.exit(1);
    });
    for (const attempt of attempts) {
      const t0 = Date.now();
      try {
        const buf = attempt.opts === undefined
          ? await screenshotDesktop()
          : await screenshotDesktop(attempt.opts);
        const ms = Date.now() - t0;
        const info = guessInfo(buf);
        const file = path.join(outDir, `${attempt.label.replace(/[^a-z0-9]+/gi, '-')}.${info.format === 'jpeg' ? 'jpg' : 'png'}`);
        fs.writeFileSync(file, buf);
        const verdict = judge(buf, info);
        if (verdict.ok) anyContent = true;
        console.log(
          `  ${verdict.ok ? c.green('OK    ') : c.red('EMPTY ')} ${attempt.label.padEnd(28)} ` +
          `${String(info.width || '?')}x${String(info.height || '?')} ${info.format} ` +
          `${buf.length} bytes ${c.dim(ms + 'ms')}`
        );
        if (!verdict.ok) console.log(`         ${c.dim(verdict.reason)}`);
        console.log(`         ${c.dim('saved ' + path.relative(process.cwd(), file))}`);
      } catch (err) {
        console.log(`  ${c.red('FAIL  ')} ${attempt.label.padEnd(28)} ${err.message.split('\n')[0]}`);
      }
    }

    console.log('');
    line();
    if (anyContent) {
      console.log(`   ${c.green('Capture works.')} Open the files in ${c.dim('doctor-captures/')}`);
      console.log('   If those images show your desktop but the app is black, the');
      console.log('   problem is streaming/viewer, not capture. Send this output plus');
      console.log('   one of those images.');
    } else {
      console.log(`   ${c.yellow('Every capture came back black or failed.')}`);
      console.log('');
      if (info && info.interactive === false) {
        console.log(`   ${c.red('Cause found:')} this process is not on the interactive desktop`);
        console.log(`   (window station ${info.station}). Nothing can be captured from here.`);
        console.log('   Double-click START.bat from File Explorer and rerun the doctor.');
        console.log('');
        console.log('   Other causes, if that does not fix it:');
      } else {
        console.log('   Most common causes, in order:');
      }
      console.log('     1. A UAC / secure-desktop prompt is on screen');
      console.log('     2. The session is an RDP session that was disconnected');
      console.log('        (start the agent from the physical console session)');
      console.log('     3. Antivirus is blocking the capture helper');
      console.log('     4. The desktop is DRM-protected content only');
      console.log('     5. The agent runs in a service/non-interactive session');
    }
    console.log('');
    line();
    console.log('');
  })();
  }
}

function guessInfo(buf) {
  if (Buffer.isBuffer(buf) && buf.length > 4) {
    if (buf.readUInt32BE(0) === 0x89504e47 && buf.length > 24) {
      return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          return { format: 'jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        const len = buf.readUInt16BE(i + 2);
        if (len < 2) break;
        i += 2 + len;
      }
      return { format: 'jpeg' };
    }
  }
  return { format: 'unknown' };
}

function judge(buf, info) {
  if (!Buffer.isBuffer(buf) || buf.length < 1000) {
    return { ok: false, reason: 'suspiciously small image' };
  }
  if (info.format === 'png') {
    try {
      const { PNG } = require('pngjs');
      const png = PNG.sync.read(buf, { skipRescale: true });
      const { data, width, height } = png;
      const stepX = Math.max(1, Math.floor(width / 20));
      const stepY = Math.max(1, Math.floor(height / 20));
      let dark = 0;
      let total = 0;
      for (let y = 0; y < height; y += stepY) {
        for (let x = 0; x < width; x += stepX) {
          const i = (y * width + x) * 4;
          if ((data[i] + data[i + 1] + data[i + 2]) / 3 < 8) dark++;
          total++;
        }
      }
      const darkRatio = total ? dark / total : 1;
      return darkRatio > 0.98
        ? { ok: false, reason: `${(darkRatio * 100).toFixed(1)}% of sampled pixels are black` }
        : { ok: true };
    } catch (err) {
      return { ok: false, reason: `PNG decode failed: ${err.message}` };
    }
  }
  // JPEG: a real 1920x1080 desktop screenshot is far larger than a flat black
  // frame at the same resolution. Not exact, but a useful signal.
  const flat = buf.length < 60000;
  return flat
    ? { ok: false, reason: `only ${buf.length} bytes for a JPEG desktop — looks like a flat/black frame` }
    : { ok: true };
}

main();
