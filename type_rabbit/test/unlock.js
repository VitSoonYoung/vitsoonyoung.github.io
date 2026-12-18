'use strict';
const file = document.querySelector('#file'), choose = document.querySelector('#choose'), statusLine = document.querySelector('#state');
choose.onclick = () => file.click();
file.onchange = async () => {
  const input = file.files[0];
  if (!input) return;
  file.value = '';
  choose.disabled = true;
  try {
    statusLine.textContent = 'Opening preview…';
    const cryptoApi = crypto.subtle;
    const privateKey = await cryptoApi.importKey('pkcs8', await input.arrayBuffer(),
      {name:'RSA-OAEP',hash:'SHA-256'}, false, ['unwrapKey']);
    const response = await fetch('app.bin', {cache:'no-store'});
    if (!response.ok) throw Error('Download failed');
    const bytes = new Uint8Array(await response.arrayBuffer());
    const offset = privateKey.algorithm.modulusLength / 8;
    const key = await cryptoApi.unwrapKey('raw', bytes.subarray(0,offset), privateKey,
      'RSA-OAEP','AES-GCM',false,['decrypt']);
    const js = await cryptoApi.decrypt({name:'AES-GCM',iv:bytes.subarray(offset,offset+12)},key,bytes.subarray(offset+12));
    const url = URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
    _flutter.buildConfig.builds[0].mainJsPath = url;
    window.addEventListener('flutter-first-frame', () => {
      document.querySelector('main')?.remove();
      URL.revokeObjectURL(url);
    },{once:true});
    await _flutter.loader.load();
  } catch (error) {
    statusLine.textContent = error instanceof DOMException ? 'This key could not unlock the preview.' : 'Could not load this build. Refresh and try again.';
    choose.disabled = false;
  }
};
