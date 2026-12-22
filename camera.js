// Kamera ve fener
let stream = null, track = null, torchOn = false;
const video = () => document.getElementById('video');
function setStatus(t) { document.getElementById('status').textContent = t; }

function cameraErrorText(e) {
  switch (e.name) {
    case 'NotAllowedError':  return 'Kamera izni reddedildi. Tarayıcı ayarlarından kamera iznini verin.';
    case 'NotFoundError':    return 'Cihazda kamera bulunamadı.';
    case 'NotReadableError': return 'Kamera başka bir uygulama tarafından kullanılıyor.';
    default:                 return 'Kamera açılamadı: ' + e.message;
  }
}

async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
  } catch (e) { setStatus(cameraErrorText(e)); return false; }
  video().srcObject = stream;
  await video().play();
  track = stream.getVideoTracks()[0];
  return true;
}

function stopCamera() {
  stream?.getTracks().forEach(t => t.stop());
  stream = track = null; torchOn = false;
  video().srcObject = null;
}

async function toggleTorch() {
  if (!track) { setStatus('Feneri kullanmak için önce kamerayı açın.'); return; }
  const caps = track.getCapabilities?.() || {};
  if (!caps.torch) { setStatus('Bu cihaz veya tarayıcı fener kontrolünü desteklemiyor.'); return; }
  try {
    torchOn = !torchOn;
    await track.applyConstraints({ advanced: [{ torch: torchOn }] });
    setStatus(torchOn ? 'Fener açık.' : 'Fener kapalı.');
  } catch (e) { torchOn = false; setStatus('Fener kontrol edilemedi: ' + e.message); }
}
