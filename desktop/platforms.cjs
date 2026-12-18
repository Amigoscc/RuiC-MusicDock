// Use first-party pages and isolated Chromium profiles. Only canonical public
// playlist identifiers can leave these views, on a deliberate import click.
const platforms = require("./sites.json");
function platform(key) {
  if (typeof key !== "string" || !Object.hasOwn(platforms, key)) throw Error("未知音乐平台");
  return platforms[key];
}
function canNavigate(key, value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
    return [...platform(key).hosts,"open.weixin.qq.com","graph.qq.com","ptlogin2.qq.com","oauth.weibo.com"].some(
      domain => url.hostname === domain || url.hostname.endsWith("." + domain));
  } catch { return false; }
}
function playlistUrl(key, value) {
  if (!canNavigate(key,value)) return null;
  const {hostname, pathname, searchParams, hash} = new URL(value);
  if (key === "netease" && hostname === "music.163.com") {
    const route = hash.startsWith("#/") ? new URL(hash.slice(1), "https://music.163.com") : new URL(value);
    if (!/\/playlist(?:\/|$)/.test(route.pathname)) return null;
    const id = route.searchParams.get("id") || route.pathname.match(/\/playlist\/(\d+)/)?.[1];
    if (/^\d+$/.test(id)) return "https://music.163.com/playlist?id=" + id;
  }
  if (key === "qq" && hostname === "y.qq.com") {
    const id = pathname.match(/\/playlist\/(\d+)/)?.[1] || searchParams.get("disstid");
    if (/^\d+$/.test(id)) return "https://y.qq.com/n/ryqq/playlist/" + id;
  }
  if (key === "kuwo" && (hostname === "www.kuwo.cn" || hostname === "m.kuwo.cn")) {
    const id = pathname.match(/\/playlist_detail\/(\d+)/)?.[1] || searchParams.get("pid");
    if (/^\d+$/.test(id)) return "https://www.kuwo.cn/playlist_detail/" + id;
  }
  return null;
}
module.exports = {platform, canNavigate, playlistUrl};
