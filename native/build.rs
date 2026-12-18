use std::{env, path::PathBuf, process::Command};
fn main() {
    println!("cargo:rerun-if-changed=macos.m");
    let file = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("macos.o");
    assert!(
        Command::new("xcrun")
            .args([
                "clang",
                "-fobjc-arc",
                "-Oz",
                "-mmacosx-version-min=14.0",
                "-c",
                "macos.m",
                "-o"
            ])
            .arg(&file)
            .status()
            .unwrap()
            .success()
    );
    println!("cargo:rustc-link-arg={}", file.display());
    for framework in ["AppKit", "WebKit", "Foundation"] {
        println!("cargo:rustc-link-lib=framework={framework}");
    }
    println!("cargo:rustc-link-lib=objc");
}
