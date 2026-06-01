const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('hapaQuestKeeper', {
  surface: 'desktop',
  version: '0.1.0'
});
