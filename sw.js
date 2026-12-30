// Recibe los avisos aunque la app esté cerrada.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch{}
 e.waitUntil(self.registration.showNotification(d.title||'Reto 15 flexiones',{body:d.body||'Aún no has mandado tu vídeo de hoy.',icon:'icon-192.png',badge:'icon-192.png',tag:d.tag||'reto',renotify:true,lang:'es'}))});
self.addEventListener('notificationclick',e=>{e.notification.close();
 e.waitUntil(self.clients.matchAll({type:'window'}).then(c=>c[0]?c[0].focus():self.clients.openWindow('./')))});
