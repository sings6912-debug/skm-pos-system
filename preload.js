const { contextBridge, ipcRenderer } = require('electron');

const skmDesktopApi = {
  isDesktop: true,
  version: '1.1.0',
  getConfig: () => ipcRenderer.invoke('skm-get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('skm-save-config', cfg),
  getPrinters: () => ipcRenderer.invoke('skm-get-printers'),
  openSettings: () => ipcRenderer.invoke('skm-open-settings'),
  printStation: (station, html, options = {}) =>
    ipcRenderer.invoke('skm-print-station', {
      station,
      html,
      printerName: options.printerName || '',
      copies: options.copies || 1
    }),
  printBatch: (jobs) => ipcRenderer.invoke('skm-print-batch', jobs),
  testPrint: (station) => ipcRenderer.invoke('skm-test-print', station)
};

contextBridge.exposeInMainWorld('SKM_DESKTOP', skmDesktopApi);

// Compatibility bridge so main.js / pos.js silent print calls work automatically on this Electron build
contextBridge.exposeInMainWorld('SKMDesktopBridge', {
  isDesktopApp: true,
  version: skmDesktopApi.version,
  getPrinters: () => skmDesktopApi.getPrinters(),
  printSilentHtml: ({ html, deviceName, copies, station } = {}) =>
    skmDesktopApi.printStation(station || 'CASHIER', html || '', {
      printerName: deviceName || '',
      copies: copies || 1
    }),
  printBatch: (jobs) => skmDesktopApi.printBatch(jobs)
});
