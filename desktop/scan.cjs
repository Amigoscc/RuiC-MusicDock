const {platform} = require("./platforms.cjs");

// Select the public sign-in entry. QR generation, expiry, authentication,
// consent and session management all stay inside the provider's page.
const entries = {
  netease: ".m-tophead a.link",
  qq: ".mod_top_login a.top_login__link",
  kuwo: ".reg_text span",
  kugou: ".cmhead1_d5._login",
  "5sing": "a.top_login_btn"
};

async function showScan(key, contents) {
  const site = platform(key);
  const expected = new URL(site.url).origin;
  if (contents.isDestroyed() || new URL(contents.getURL()).origin !== expected) return false;
  // Isolated world, no preload or Electron objects on a provider page. Wait
  // for hydration, but stop after one click or when navigating away.
  const source = `(async () => {
    for (let attempt = 0; attempt < 26; attempt++) {
      await new Promise(resolve => setTimeout(resolve, attempt ? 230 : 550));
      if (location.origin !== ${JSON.stringify(expected)}) return false;
      const link = [...document.querySelectorAll(${JSON.stringify(entries[key])})]
        .find(node => node.getBoundingClientRect().width && /^登\\s*[录陆]$/.test(node.innerText.trim()));
      if (link) { link.click(); return true; }
    }
    return false;
  })()`;
  return contents.executeJavaScriptInIsolatedWorld(1024,[{code:source}]);
}
module.exports = {showScan};
