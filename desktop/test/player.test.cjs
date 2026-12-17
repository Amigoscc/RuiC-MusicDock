const test = require("node:test");
const assert = require("node:assert/strict");
const {parseLyrics, lyricRows, lineAt} = require("../../web/lyrics.js");
const {platform, canNavigate, playlistUrl} = require("../platforms.cjs");

test("online and library payloads share the same lyric timeline", () => {
  const lrc = "[ti:sample]\n[00:01.49]A\n[00:02.05]B";
  assert.deepEqual(lyricRows({lyrics:{lrc}}),lyricRows({lrc}));
  assert.deepEqual(lyricRows({lyrics:{lrc, translated:"[00:01.490]甲"}})[0],{time:1.49,text:"A\n甲"});
});
test("offset, multiple stamps, and backward seek", () => {
  const rows = parseLyrics("[offset:+250]\n[00:05.25][00:01.25]a\n[00:03.250]b");
  assert.deepEqual(rows.map(x=>x.time),[1,3,5]);
  assert.equal(lineAt(rows,5),2);
  assert.equal(lineAt(rows,3.2),1);
  assert.equal(lineAt(rows,0),-1);
});
test("plain text and missing lyrics", () => {
  assert.deepEqual(parseLyrics("[ar:歌手]\n第一行\n第二行"), [{time:null,text:"第一行"},{time:null,text:"第二行"}]);
  assert.deepEqual(parseLyrics(""),[]);
});
test("only HTTPS music platform pages can open in a provider window", () => {
  for (const k of ["netease","qq","kuwo","kugou","5sing"]) assert.ok(canNavigate(k,platform(k).url));
  for (const url of ["https://y.qq.com.example.org","http://y.qq.com","file:///tmp","https://localhost","https://foo@y.qq.com/"]) {
    assert.equal(canNavigate("qq",url),false);
  }
  assert.throws(()=>platform("__proto__"));
});
test("imports only canonical public playlist IDs", () => {
  assert.equal(playlistUrl("netease","https://music.163.com/#/my/m/music/playlist?id=123&foo=private"),"https://music.163.com/playlist?id=123");
  assert.equal(playlistUrl("netease","https://music.163.com/#/song?id=123"),null);
  assert.equal(playlistUrl("qq","https://y.qq.com/n/ryqq/playlist/555?ref=extra"),"https://y.qq.com/n/ryqq/playlist/555");
  assert.equal(playlistUrl("kuwo","https://www.kuwo.cn/playlist_detail/777"),"https://www.kuwo.cn/playlist_detail/777");
  assert.equal(playlistUrl("kuwo","https://www.kuwo.cn/playlist_detail/foo"),null);
});
