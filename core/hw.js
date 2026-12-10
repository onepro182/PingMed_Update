'use strict';
/*
 * Détection du poste : mémoire, cœurs, GPU.
 * Sert à proposer le modèle local qui tient sur la machine du médecin,
 * sans rien télécharger sans son accord.
 */
const os = require('os');
const { execFile } = require('child_process');

function totalRamGB() {
  const bytes = os.totalmem();
  return Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10;
}

function cpuCores() {
  const list = os.cpus() || [];
  return list.length || 1;
}

function cpuName() {
  const list = os.cpus() || [];
  return list.length ? String(list[0].model || '').trim() : '';
}

// GPU : lecture du nom des cartes. Aucune requête réseau, uniquement le système.
function gpuNames(cb) {
  if (process.platform === 'win32') {
    const ps = 'Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name';
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 4000, windowsHide: true }, (err, stdout) => {
      if (err) return cb([]);
      cb(String(stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
    });
    return;
  }
  if (process.platform === 'linux') {
    execFile('sh', ['-c', 'lspci 2>/dev/null | grep -iE "vga|3d|display" | cut -d: -f3-'], { timeout: 4000 }, (err, stdout) => {
      if (err) return cb([]);
      cb(String(stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
    });
    return;
  }
  cb([]);
}

// Un GPU "utile" ici = carte dédiée. Les chipsets intégrés (Intel HD/UHD/Iris,
// AMD Radeon Graphics intégré, Microsoft Basic Display) ne comptent pas.
function classifyGpu(names) {
  const list = (names || []).filter(Boolean);
  const integrated = /(intel.*(hd|uhd|iris|graphics)|radeon\(tm\) graphics|radeon graphics|microsoft basic display|microsoft remote|virtualbox|vmware|parallels|llvmpipe|swiftshader)/i;
  const dedicated = list.filter((n) => !integrated.test(n));
  return {
    names: list,
    hasDedicated: dedicated.length > 0,
    label: dedicated.length ? dedicated.join(' · ') : (list.length ? list.join(' · ') : ''),
  };
}

function detect() {
  return new Promise((resolve) => {
    const ramGB = totalRamGB();
    const cores = cpuCores();
    const base = { ramGB, cores, cpu: cpuName(), platform: process.platform, arch: process.arch, gpu: { names: [], hasDedicated: false, label: '' } };
    gpuNames((names) => {
      base.gpu = classifyGpu(names);
      resolve(base);
    });
  });
}

module.exports = { detect, totalRamGB, cpuCores, classifyGpu };
