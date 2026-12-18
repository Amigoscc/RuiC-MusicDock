use serde_json::{Value as V, json};
use std::{
    fs,
    io::{Read, Seek, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, mpsc},
    thread,
    time::{Duration, Instant},
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
mod db;
mod jobs;
mod media;
mod net;
mod server;
mod sources;
fn s(v: &V) -> &str {
    v.as_str().unwrap_or("")
}
fn random() -> u64 {
    let mut buf = [0u8; 8];
    // macOS 的系统随机数生成器会填满整个缓冲区。
    unsafe {
        libc::arc4random_buf(buf.as_mut_ptr().cast(), buf.len());
    }
    u64::from_ne_bytes(buf)
}
fn lyrics(db: &Mutex<db::Db>, t: &V) -> V {
    let uid = s(&t["uid"]);
    if let Some(v) = db.lock().unwrap().lyrics(uid) {
        return v;
    }
    let result = sources::lyrics(t);
    db.lock().unwrap().save_lyrics(uid, &result);
    result
}
fn start() -> Result<()> {
    let server = tiny_http::Server::http("127.0.0.1:18765")
        .or_else(|_| tiny_http::Server::http("127.0.0.1:0"))?;
    let host = server
        .server_addr()
        .to_ip()
        .ok_or("无法启动本地服务")?
        .to_string();
    let db = db::Db::open()?;
    let count = db.settings()?["concurrency"].as_u64().unwrap_or(2) as usize;
    let db = Arc::new(Mutex::new(db));
    let jobs = jobs::Queue::new(db.clone(), count);
    let exe = std::env::current_exe()?;
    let dir = exe.parent().ok_or("未找到应用目录")?.join("../Resources");
    let web = if dir.join("web/index.html").exists() {
        dir.join("web")
    } else {
        if exe.parent().and_then(Path::file_name) == Some(std::ffi::OsStr::new("MacOS")) {
            return Err("应用缺少 web 资源".into());
        }
        // 仅开发构建使用源码路径，避免将本机项目目录写入发行包。
        #[cfg(debug_assertions)]
        let source = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../web");
        #[cfg(not(debug_assertions))]
        let source = {
            let cwd = std::env::current_dir()?;
            if cwd.join("web/index.html").is_file() {
                cwd.join("web")
            } else {
                cwd.join("../web")
            }
        };
        source
    };
    let prefix = format!(
        "/{:016x}{:016x}{:016x}{:016x}/",
        random(),
        random(),
        random(),
        random()
    );
    let url = format!("http://{host}{prefix}");
    let state = Arc::new(server::State {
        db,
        jobs,
        web,
        host,
        prefix,
        start: Instant::now(),
    });
    let serve = move || {
        for req in server.incoming_requests() {
            let st = state.clone();
            thread::spawn(move || server::handle(req, &st));
        }
    };
    if std::env::args().nth(1).as_deref() == Some("--serve") {
        println!("READY {url}");
        serve();
    } else {
        thread::spawn(serve);
        window(&url);
    }
    Ok(())
}
fn main() {
    if let Err(e) = start() {
        eprintln!("音乐坞启动失败：{e}");
        std::process::exit(1)
    }
}

use std::ffi::{CStr, CString, c_char};
fn window(url: &str) {
    unsafe extern "C" {
        fn musicdock_run(url: *const c_char, sites: *const c_char);
    }
    let sites = CString::new(include_str!("../../desktop/sites.json")).unwrap();
    let origin = CString::new(url).unwrap();
    // 本机窗口退出之前，这两个 CString 一直存活。
    unsafe { musicdock_run(origin.as_ptr(), sites.as_ptr()) }
}
// 仅由 AppKit 的文件选择和拖放回调调用。网页不能指定任意磁盘路径。
#[unsafe(no_mangle)]
unsafe extern "C" fn md_tags(raw: *const c_char) -> *mut c_char {
    use std::os::unix::ffi::OsStrExt;
    let path = Path::new(std::ffi::OsStr::from_bytes(
        unsafe { CStr::from_ptr(raw) }.to_bytes(),
    ));
    let v = if media::audio_mime(path).is_some() && path.is_file() {
        media::tags(path).unwrap_or(json!({}))
    } else {
        json!({})
    };
    CString::new(v.to_string()).unwrap().into_raw()
}
#[unsafe(no_mangle)]
unsafe extern "C" fn md_playlist(raw: *const c_char, platform: *const c_char) -> *mut c_char {
    let url = unsafe { CStr::from_ptr(raw) }.to_str().unwrap_or_default();
    let site = unsafe { CStr::from_ptr(platform) }
        .to_str()
        .unwrap_or_default();
    let Some((key, id)) = sources::detect(url).filter(|(key, _)| *key == site) else {
        return std::ptr::null_mut();
    };
    let prefix = match key {
        "qq" => "https://y.qq.com/n/ryqq/playlist/",
        "kuwo" => "https://www.kuwo.cn/playlist_detail/",
        _ => "https://music.163.com/playlist?id=",
    };
    CString::new(format!("{prefix}{id}")).unwrap().into_raw()
}
#[unsafe(no_mangle)]
unsafe extern "C" fn md_free(p: *mut c_char) {
    drop(unsafe { CString::from_raw(p) });
}

#[cfg(test)]
mod tests {
    use super::*;
    struct Scratch(PathBuf);
    impl Scratch {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("musicdock-{:016x}", random()));
            fs::create_dir(&dir).unwrap();
            Self(dir)
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn sample() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../web/tide.mp3")
    }
    #[test]
    fn settings_transactions_and_private_cache() -> Result<()> {
        let tmp = Scratch::new();
        let path = tmp.0.join("library.db");
        let mut db = db::Db::at(&path, tmp.0.clone())?;
        let state = db.settings()?;
        assert!(
            db.update(&json!({"mirror_enabled":false,"save_dir":"relative"}))
                .is_err()
        );
        assert_eq!(db.settings()?, state);
        assert!(db.update(&json!({"concurrency":6})).is_err());
        db.update(&json!({"quality_pref":"standard","concurrency":3}))?;
        let v = db.remember(vec![sources::Track(
            json!({"uid":"abc"}),
            json!({"private":"url"}),
        )])?;
        assert!(v[0].get("private").is_none());
        assert_eq!(db.track("abc")?.1["private"], "url");
        drop(db);
        let db = db::Db::at(&path, tmp.0.clone())?;
        assert!(db.track("abc").is_err());
        assert_eq!(db.settings()?["concurrency"], 3);
        Ok(())
    }
    #[test]
    fn audio_metadata() -> Result<()> {
        let tags = media::tags(&sample())?;
        assert_eq!(tags["title"], "潮汐来信");
        assert_eq!(tags["artist_text"], "MusicDock");
        assert_eq!(media::decode_lrc(&[0xcd, 0xed, 0xb7, 0xe7]), "晚风");
        media::validate(&sample(), 60.)?;
        assert!(media::validate(&sample(), 240.).is_err());
        assert_eq!(net::decode(&net::encode("春 / 1:3+?%")), "春 / 1:3+?%");
        Ok(())
    }
    #[test]
    fn offline_download_and_library() -> Result<()> {
        let tmp = Scratch::new();
        let db = Arc::new(Mutex::new(db::Db::at(
            &tmp.0.join("library.db"),
            tmp.0.clone(),
        )?));
        let server = tiny_http::Server::http("127.0.0.1:0")?;
        let base = format!("http://{}", server.server_addr());
        let handle = thread::spawn(move || {
            for req in server.incoming_requests().take(2) {
                if req.url() == "/art" {
                    req.respond(tiny_http::Response::from_data(
                        include_bytes!("../../assets/wechat-donate.png").as_slice(),
                    ))
                    .unwrap()
                } else {
                    req.respond(tiny_http::Response::from_file(
                        fs::File::open(sample()).unwrap(),
                    ))
                    .unwrap()
                }
            }
        });
        let row = json!({"uid":"wikimedia:1","source":"wikimedia","source_id":"1","title":"晚风","artist_text":"音乐坞","artists":["音乐坞"],"album":"海边","max_quality":"128k","duration":60,"cover_url":format!("{base}/art")});
        db.lock()
            .unwrap()
            .save_lyrics("wikimedia:1", &json!({"lrc":"[00:01]晚风"}));
        let task = sources::Track(row, json!({"url":format!("{base}/song"),"ext":"mp3"}));
        let q = jobs::Queue::new(db.clone(), 1);
        let rx = q.lock().unwrap().subscribe();
        let jobs = q
            .lock()
            .unwrap()
            .enqueue(vec![task.clone(), task], "standard");
        assert_eq!(jobs["jobs"][0]["id"], jobs["jobs"][1]["id"]);
        loop {
            let v: V = serde_json::from_str(&rx.recv_timeout(Duration::from_secs(8))?)?;
            if v["job"]["status"] == "failed" {
                panic!("{}", v["job"]["error"])
            }
            if v["type"] == "library" {
                break;
            }
        }
        handle.join().unwrap();
        let db = db.lock().unwrap();
        let lib = db.library("晚", 500)?;
        assert_eq!(lib["stats"]["count"], 1);
        let item = &lib["items"][0];
        let p = Path::new(s(&item["path"]));
        let tags = media::tags(p)?;
        assert_eq!(tags["title"], "晚风");
        assert_eq!(tags["lrc"], "[00:01]晚风");
        assert!(tags["art"].is_string());
        assert!(p.with_extension("lrc").exists());
        assert!(p.with_extension("png").exists());
        db.delete(item["id"].as_i64().unwrap(), true)?;
        assert!(!p.exists());
        assert!(!p.with_extension("lrc").exists());
        assert_eq!(db.stats()?["count"], 0);
        Ok(())
    }
}
