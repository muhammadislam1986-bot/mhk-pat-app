// Direct Bluetooth printing to NIIMBOT printers (tested target: M2_H, 300 dpi).
// Adds one "Print to Niimbot" button next to Share Label. Nothing else in the app is changed.
// Uses niimbluelib (MIT, MultiMote) loaded from ./niimbluelib.min.js
(function(){
  let client = null;

  function nbAlert(msg){
    if(typeof brandedAlert === 'function') brandedAlert(msg); else alert(msg);
  }

  function setBusy(btn, busy, text){
    btn.disabled = busy;
    btn.textContent = text || '🖨️ Print to Niimbot';
  }

  async function getClient(){
    const lib = window.niimbluelib;
    if(!lib) throw new Error('Printer library did not load. Check internet and reload the app.');
    if(!lib.NiimbotBluetoothClient.isAvailable()){
      throw new Error('Bluetooth printing is not available here. Open the app in Chrome on Android and make sure Bluetooth is on.');
    }
    if(client && client.isConnected && client.isConnected()) return client;
    client = new lib.NiimbotBluetoothClient();
    client.on('disconnect', ()=>{ client = null; });
    await client.connect(); // first time: phone shows a list, pick the M2_H
    return client;
  }

  // Draw the same label as Save/Share, at the printer's real pixel size, pure black & white.
  function buildLabelCanvas(dpi){
    return new Promise((resolve, reject)=>{
      const data = getLabelData();
      if(!data){ reject(new Error('No label to print')); return; }
      const size = getSelectedLabelSize();
      const wMm = parseFloat(String(size.w).replace('mm','')) || 50;
      const hMm = parseFloat(String(size.h).replace('mm','')) || 30;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(wMm / 25.4 * dpi);
      canvas.height = Math.round(hMm / 25.4 * dpi);
      const ctx = canvas.getContext('2d');
      const finish = (img)=>{
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawThermalLabel(ctx, canvas, data, img);
        const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = px.data;
        for(let i = 0; i < d.length; i += 4){
          const a = d[i+3] / 255;
          const lum = (0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2]) * a + 255 * (1 - a);
          const v = lum < 160 ? 0 : 255;
          d[i] = d[i+1] = d[i+2] = v; d[i+3] = 255;
        }
        ctx.putImageData(px, 0, 0);
        resolve(canvas);
      };
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = ()=>finish(img);
      img.onerror = ()=>finish(null);
      img.src = qrImageUrl(data, 180);
    });
  }

  async function printToNiimbot(btn){
    const lib = window.niimbluelib;
    let task = null;
    try{
      setBusy(btn, true, 'Connecting…');
      const c = await getClient();
      const meta = c.getModelMetadata ? c.getModelMetadata() : null;
      const dpi = (meta && meta.dpi) || 300;
      const direction = (meta && meta.printDirection) || 'top';
      const taskType = (c.getPrintTaskType && c.getPrintTaskType()) || 'B1';

      setBusy(btn, true, 'Printing…');
      const canvas = await buildLabelCanvas(dpi);
      const encoded = lib.ImageEncoder.encodeCanvas(canvas, lib.PageColorType.SingleColor, direction);
      task = c.protocol.newPrintTask(taskType, {
        totalPages: 1,
        statusPollIntervalMs: 100,
        statusTimeoutMs: 8000,
        density: (meta && meta.densityDefault) || 3
      });
      await task.printInit();
      await task.printPage(encoded, 1);
      await task.waitForPageFinished();
      await task.waitForFinished();
    }catch(e){
      console.error(e);
      const msg = String((e && e.message) || e);
      if(!/cancel|chooser|no device selected/i.test(msg)) nbAlert('Niimbot print failed: ' + msg);
    }finally{
      if(task){ try{ await task.printEnd(); }catch(_){} }
      setBusy(btn, false);
    }
  }

  function addButton(){
    const share = document.getElementById('shareLabelBtn');
    if(!share || document.getElementById('niimbotPrintBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'niimbotPrintBtn';
    btn.className = 'secondary';
    btn.textContent = '🖨️ Print to Niimbot';
    btn.onclick = ()=>printToNiimbot(btn);
    share.insertAdjacentElement('afterend', btn);
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
})();
