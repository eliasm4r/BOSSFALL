// Peer-to-peer links (PeerJS public broker + WebRTC). Star layout:
// the host owns the room and keeps one connection per player; players only talk to the host.
window.Net = (() => {
  const PREFIX = 'bossfall-v1-';
  let peer = null, h = {};
  const conns = new Set();

  function host(code, handlers) {
    h = handlers;
    return new Promise((ok, ko) => {
      peer = new Peer(PREFIX + code);
      peer.on('open', () => ok());
      peer.on('connection', c => {
        conns.add(c);
        c.on('data', m => h.onMessage?.(c, m));
        c.on('close', () => { conns.delete(c); h.onLeave?.(c); });
        c.on('error', () => { conns.delete(c); h.onLeave?.(c); });
      });
      peer.on('error', e => (e.type === 'unavailable-id' ? ko(new Error('taken')) : (ko(e), h.onError?.(e))));
      peer.on('disconnected', () => peer && !peer.destroyed && peer.reconnect());
    });
  }

  let toHost = null;
  function join(code, handlers) {
    h = handlers;
    return new Promise((ok, ko) => {
      peer = new Peer();
      peer.on('error', e => ko(new Error(e.type === 'peer-unavailable' ? 'Salon introuvable. Vérifie le code.' : 'Connexion impossible (' + e.type + ').')));
      peer.on('open', () => {
        const c = peer.connect(PREFIX + code, { reliable: true });
        toHost = c;
        c.on('open', () => ok());
        c.on('data', m => h.onMessage?.(c, m));
        c.on('close', () => h.onLeave?.(c));
        setTimeout(() => ko(new Error('Pas de réponse du salon.')), 12000);
      });
    });
  }

  // Host: broadcast to every player. Player: send to host.
  const send = m => {
    if (toHost) return toHost.open && toHost.send(m);
    conns.forEach(c => c.open && c.send(m));
  };
  const close = () => {
    conns.forEach(c => c.close());
    conns.clear();
    toHost?.close();
    peer?.destroy();
    peer = toHost = null;
  };

  return { host, join, send, close };
})();
