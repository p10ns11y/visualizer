use std::io::{self, Write};
use std::process::ExitCode;

fn main() -> ExitCode {
    match std::env::args().nth(1).as_deref() {
        Some("check") => {
            let repo = match command_repo() {
                Ok(path) => path,
                Err(code) => return code,
            };
            match liturgy::check_main(&repo) {
                Ok(report) => {
                    let mut out = io::stdout().lock();
                    if out.write_all(report.body.as_bytes()).is_err() {
                        return ExitCode::from(1);
                    }
                    if report.diffs == 0 && report.findings.is_empty() {
                        ExitCode::SUCCESS
                    } else {
                        ExitCode::from(1)
                    }
                }
                Err(error) => {
                    eprintln!("liturgy: {error}");
                    ExitCode::from(1)
                }
            }
        }
        Some("index") => {
            let repo = match command_repo() {
                Ok(path) => path,
                Err(code) => return code,
            };
            match liturgy::index_bytes(&repo) {
                Ok(bytes) => {
                    let mut out = io::stdout().lock();
                    if out.write_all(&bytes).is_err() {
                        return ExitCode::from(1);
                    }
                    ExitCode::SUCCESS
                }
                Err(error) => {
                    eprintln!("liturgy: {error}");
                    ExitCode::from(1)
                }
            }
        }
        _ => {
            usage();
            ExitCode::from(2)
        }
    }
}

fn usage() {
    eprintln!("usage: liturgy index | liturgy check");
}

fn command_repo() -> Result<std::path::PathBuf, ExitCode> {
    if std::env::args().nth(2).is_some() {
        usage();
        return Err(ExitCode::from(2));
    }
    repo_root().ok_or_else(|| {
        eprintln!("liturgy: cannot find the repository root");
        ExitCode::from(1)
    })
}

fn repo_root() -> Option<std::path::PathBuf> {
    let manifest = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest
        .parent()?
        .parent()
        .map(std::path::Path::to_path_buf)
}
