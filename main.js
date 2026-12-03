const { app, BrowserWindow, ipcMain, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const CONFIG_PATH = path.join(app.getPath('userData'), 'skm-pos-config.json');
const BRIDGE_PORT = 18181;

const DEFAULT_CONFIG = {
  posUrl: 'https://sings6912-debug.github.io/skm-pos-system/',
  paperWidthMm: 80,
  silentPrint: true,
  fullscreen: false,
  printers: {
    cashier: '',
    drinks: '',
    noodles: '',
    snacks: '',
    hotpot: ''
  }
};

let mainWindow = null;
let settingsWindow = null;
let config = loadConfig();

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        printers: { ...DEFAULT_CONFIG.printers, ...(parsed.printers || {}) }
      };
    }
  } catch (err) {
    console.error('Failed to load config:', err);
  }
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
}

function saveConfig(newCfg) {
  config = {
    ...config,
    ...newCfg,
    printers: { ...config.printers, ...(newCfg.printers || {}) }
  };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8');
  return config;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: 'SKM POS Desktop',
    backgroundColor: '#1a1512',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    fullscreen: !!config.fullscreen,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  loadPosUrl();

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDesc) => {
    const offlineHtml = `
      <!DOCTYPE html>
      <html lang="km">
      <head>
        <meta charset="UTF-8" />
        <style>
          body { margin:0; font-family: 'Segoe UI', sans-serif; background:#1a1512; color:#f5ede6;
                 display:flex; align-items:center; justify-content:center; height:100vh; text-align:center; }
          .card { background:#261f1b; border:1px solid #3f332c; border-radius:16px; padding:32px; max-width:460px; }
          h2 { color:#e0b07a; margin-top:0; }
          p { color:#cbbab0; line-height:1.6; }
          .url { font-size:13px; color:#9c887d; word-break:break-all; margin:12px 0; }
          button { background:#d4a373; color:#1a1512; border:none; padding:10px 18px; border-radius:8px;
                   font-weight:700; cursor:pointer; margin:6px; font-size:14px; }
          button.sec { background:#3a2f29; color:#f5ede6; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>មិនអាចតភ្ជាប់ទៅ SKM POS បានទេ</h2>
          <p>សូមពិនិត្យអ៊ីនធឺណិត ឬពិនិត្យតំណ URL ក្នុងការកំណត់។<br/>(${errorCode}: ${errorDesc})</p>
          <div class="url">${config.posUrl}</div>
          <button onclick="location.href='${config.posUrl}'">ព្យាយាមម្តងទៀត (Retry)</button>
          <button class="sec" onclick="window.SKM_DESKTOP && window.SKM_DESKTOP.openSettings()">កំណត់ URL & ម៉ាស៊ីនព្រីន</button>
        </div>
      </body>
      </html>`;
    mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(offlineHtml));
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  buildMenu();
}

function loadPosUrl() {
  if (!mainWindow) return;
  const target = (config.posUrl || DEFAULT_CONFIG.posUrl).trim();
  mainWindow.loadURL(target);
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 680,
    height: 700,
    resizable: true,
    parent: mainWindow || undefined,
    title: 'ការកំណត់ SKM POS & ម៉ាស៊ីនព្រីន ៥ ស្ថានីយ៍',
    backgroundColor: '#1a1512',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function buildMenu() {
  const template = [
    {
      label: 'SKM POS',
      submenu: [
        {
          label: 'កំណត់ម៉ាស៊ីនព្រីន ៥ គ្រឿង & URL (Settings)',
          accelerator: 'CmdOrCtrl+Shift+P',
          click: () => openSettingsWindow()
        },
        {
          label: 'ផ្ទុកឡើងវិញ (Reload)',
          accelerator: 'F5',
          click: () => mainWindow && mainWindow.webContents.reload()
        },
        {
          label: 'ទៅទំព័រដើម (Home URL)',
          click: () => loadPosUrl()
        },
        { type: 'separator' },
        {
          label: 'ពេញអេក្រង់ (Fullscreen)',
          accelerator: 'F11',
          click: () => {
            if (!mainWindow) return;
            const next = !mainWindow.isFullScreen();
            mainWindow.setFullScreen(next);
            saveConfig({ fullscreen: next });
          }
        },
        {
          label: 'DevTools (Debug)',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: () => mainWindow && mainWindow.webContents.toggleDevTools()
        },
        { type: 'separator' },
        { role: 'quit', label: 'ចាកចេញ (Exit)' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function getSystemPrinters() {
  const win = mainWindow || settingsWindow;
  if (!win || win.isDestroyed()) return [];
  const list = await win.webContents.getPrintersAsync();
  return list.map((p) => ({
    name: p.name,
    displayName: p.displayName || p.name,
    isDefault: !!p.isDefault,
    status: p.status
  }));
}

function wrapReceiptHtml(innerHtml, paperWidthMm) {
  const isFullDoc = /<html[\s>]/i.test(innerHtml);
  if (isFullDoc) return innerHtml;
  const w = paperWidthMm === 58 ? '54mm' : '76mm';
  return `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: ${paperWidthMm || 80}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body {
    width: ${w};
    margin: 0 auto;
    padding: 4px 2px 12px 2px;
    font-family: 'Khmer OS Battambang', 'Noto Sans Khmer', 'Segoe UI', Arial, sans-serif;
    font-size: 13px;
    line-height: 1.45;
    color: #000;
    background: #fff;
  }
  hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 2px 0; vertical-align: top; }
  .right { text-align: right; }
  .center { text-align: center; }
  .bold { font-weight: 700; }
</style>
</head>
<body>${innerHtml}</body>
</html>`;
}

function printHtmlToPrinter({ station = 'cashier', html = '', printerName = '', copies = 1 }) {
  return new Promise((resolve) => {
    const mappedName = printerName || (config.printers && config.printers[station]) || '';
    const finalHtml = wrapReceiptHtml(html, config.paperWidthMm || 80);

    const tempFile = path.join(
      os.tmpdir(),
      `skm_print_${Date.now()}_${Math.random().toString(36).slice(2)}.html`
    );

    try {
      fs.writeFileSync(tempFile, finalHtml, 'utf-8');
    } catch (err) {
      return resolve({ ok: false, station, error: 'Write temp file failed: ' + err.message });
    }

    const printWin = new BrowserWindow({
      show: false,
      width: 360,
      height: 600,
      webPreferences: {
        offscreen: false,
        sandbox: false
      }
    });

    const cleanup = () => {
      try {
        if (!printWin.isDestroyed()) printWin.close();
      } catch (_) {}
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch (_) {}
    };

    printWin.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        const printOptions = {
          silent: config.silentPrint !== false,
          printBackground: true,
          copies: Math.max(1, Number(copies) || 1),
          margins: { marginType: 'none' }
        };
        if (mappedName && mappedName.trim()) {
          printOptions.deviceName = mappedName.trim();
        }
        printWin.webContents.print(printOptions, (success, failureReason) => {
          cleanup();
          resolve({
            ok: !!success,
            station,
            printer: mappedName || '(Default Printer)',
            error: success ? null : failureReason || 'Unknown print error'
          });
        });
      }, 250);
    });

    printWin.webContents.once('did-fail-load', (_e, _c, desc) => {
      cleanup();
      resolve({ ok: false, station, error: 'Load failed: ' + desc });
    });

    printWin.loadFile(tempFile);
  });
}

// IPC Handlers
ipcMain.handle('skm-get-config', () => config);
ipcMain.handle('skm-save-config', (_event, newCfg) => {
  const prevUrl = config.posUrl;
  const saved = saveConfig(newCfg);
  if (mainWindow && newCfg.posUrl && newCfg.posUrl.trim() !== prevUrl) {
    loadPosUrl();
  }
  return saved;
});
ipcMain.handle('skm-get-printers', async () => getSystemPrinters());
ipcMain.handle('skm-open-settings', () => {
  openSettingsWindow();
  return true;
});
ipcMain.handle('skm-print-station', async (_event, payload) => {
  return printHtmlToPrinter(payload || {});
});
ipcMain.handle('skm-print-batch', async (_event, jobs) => {
  const results = [];
  for (const job of Array.isArray(jobs) ? jobs : []) {
    // Print sequentially to prevent Windows spooler collisions
    const res = await printHtmlToPrinter(job);
    results.push(res);
  }
  return results;
});
ipcMain.handle('skm-test-print', async (_event, station) => {
  const labels = {
    cashier: 'CASHIER / វិក្កយបត្រគិតលុយ',
    drinks: 'DRINKS / ស្ថានីយ៍ភេសជ្ជៈ (ទឹក)',
    noodles: 'NOODLES / ស្ថានីយ៍មីហឹរ',
    snacks: 'SNACKS / ស្ថានីយ៍នំ និងអាហារសម្រន់',
    hotpot: 'HOT POT / ស្ថានីយ៍ស៊ុប Hot Pot'
  };
  const now = new Date().toLocaleString('km-KH');
  const html = `
    <div class="center bold" style="font-size:16px;">SKM POS - TEST PRINT</div>
    <div class="center">${labels[station] || station}</div>
    <hr />
    <div><b>ស្ថានីយ៍៖</b> ${station}</div>
    <div><b>ម៉ាស៊ីនព្រីន៖</b> ${(config.printers && config.printers[station]) || 'Default Windows Printer'}</div>
    <div><b>ម៉ោងតេស្ត៖</b> ${now}</div>
    <hr />
    <div class="center">តេស្តការព្រីនស្ងាត់ជោគជ័យ! ✓</div>
  `;
  return printHtmlToPrinter({ station, html });
});

// Local HTTP Print Bridge (127.0.0.1:18181) for maximum compatibility with external pages / Chrome
function startLocalBridgeServer() {
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    if (req.method === 'GET' && req.url === '/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, app: 'SKM POS Desktop', version: '1.0.0', printers: config.printers }));
    }

    if (req.method === 'GET' && req.url === '/printers') {
      const printers = await getSystemPrinters();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, printers }));
    }

    if (req.method === 'POST' && (req.url === '/print' || req.url === '/print-batch')) {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', async () => {
        try {
          const data = JSON.parse(body || '{}');
          if (req.url === '/print-batch' && Array.isArray(data.jobs)) {
            const results = [];
            for (const job of data.jobs) {
              results.push(await printHtmlToPrinter(job));
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ ok: true, results }));
          }
          const result = await printHtmlToPrinter(data);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  });

  server.on('error', (err) => {
    console.warn('Local bridge port busy:', err.message);
  });

  server.listen(BRIDGE_PORT, '127.0.0.1', () => {
    console.log(`SKM Print Bridge listening on http://127.0.0.1:${BRIDGE_PORT}`);
  });
}

app.whenReady().then(() => {
  createMainWindow();
  startLocalBridgeServer();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
