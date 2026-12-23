(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.RivalsData = factory;
})(globalThis, function createLoader(versions, request = fetch) {
  const cache = new Map();
  function load(name, version = versions[name]) {
    const url = 'data/' + name + '.json?v=' + encodeURIComponent(version);
    if (!cache.has(url)) {
      const pending = request(url).then(response => {
        if (!response.ok) throw Error(name + ' HTTP ' + response.status);
        return response.json();
      }).catch(error => {
        cache.delete(url); // A later click can retry a failed request.
        throw error;
      });
      cache.set(url, pending);
    }
    return cache.get(url);
  }
  return {
    load,
    detail: hero => load('heroes/' + hero.id, hero.version)
  };
});
