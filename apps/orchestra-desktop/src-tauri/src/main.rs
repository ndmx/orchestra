#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    io::{self, BufRead, BufReader},
    process::{Child, Command, Stdio},
    sync::{mpsc, Mutex},
    thread,
    time::Duration,
};
use tauri::{webview::NewWindowResponse, WebviewUrl, WebviewWindowBuilder};

struct Conductor(Child);

impl Drop for Conductor {
    fn drop(&mut self) {
        // Closing the control pipe asks Uvicorn to flush sessions and exit.
        self.0.stdin.take();
        for _ in 0..100 {
            if matches!(self.0.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(50));
        }
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn launch() -> io::Result<(Conductor, String, String)> {
    let path = std::env::current_exe()?.with_file_name(format!(
        "orchestra-conductor{}",
        std::env::consts::EXE_SUFFIX
    ));
    let mut cmd = Command::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = Conductor(cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn()?);
    let stdout = child.0.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Some(ready) = line.strip_prefix("READY ") {
                let _ = tx.send(ready.to_owned());
            }
        }
    });
    let ready = rx
        .recv_timeout(Duration::from_secs(45))
        .map_err(io::Error::other)?;
    let (port, token) = ready
        .split_once(' ')
        .ok_or_else(|| io::Error::other("Invalid handshake"))?;
    let port = port.parse::<u16>().map_err(io::Error::other)?;
    if token.len() != 64 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(io::Error::other("Invalid launch token"));
    }
    Ok((child, format!("http://127.0.0.1:{port}/"), token.to_owned()))
}

fn main() {
    let (child, address, token) = launch().expect("Orchestra could not start its local conductor");
    let process = Mutex::new(Some(child));
    let app = tauri::Builder::default()
        .setup(move |app| {
            let url = tauri::Url::parse(&address)?;
            let home = url.clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("Orchestra")
                .inner_size(1180.0, 790.0)
                .min_inner_size(790.0, 580.0)
                .initialization_script(format!(
                    "if(location.href === '{address}') window.__ORCHESTRA_PATH__ = '/{token}';"
                ))
                .on_navigation(move |url| url == &home)
                .on_new_window(|url, _| {
                    if url.scheme() == "https" {
                        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Could not create Orchestra window");
    app.run(move |_, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            process.lock().unwrap().take();
        }
    });
}
