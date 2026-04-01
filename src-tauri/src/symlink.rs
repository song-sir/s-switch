use crate::error::AppError;
use std::fs;
use std::path::Path;

pub enum LinkCheck {
    Clear,
    AlreadyLinked,
    DifferentLink(String),
    RegularExists,
}

pub fn check_target(target: &Path, expected_source: &Path) -> LinkCheck {
    if !target.exists() && target.symlink_metadata().is_err() {
        return LinkCheck::Clear;
    }

    if let Ok(metadata) = target.symlink_metadata() {
        if metadata.file_type().is_symlink() {
            if let Ok(link_target) = fs::read_link(target) {
                if link_target == expected_source {
                    return LinkCheck::AlreadyLinked;
                } else {
                    return LinkCheck::DifferentLink(link_target.to_string_lossy().to_string());
                }
            }
        }
    }

    LinkCheck::RegularExists
}

#[allow(unused_variables)]
pub fn create_link(source: &Path, target: &Path, is_dir: bool) -> Result<(), AppError> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }

    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(source, target)?;
    }

    #[cfg(windows)]
    {
        if is_dir {
            if let Err(_) = std::os::windows::fs::symlink_dir(source, target) {
                // Fall back to junction on Windows
                std::process::Command::new("cmd")
                    .args(["/c", "mklink", "/J",
                        &target.to_string_lossy(),
                        &source.to_string_lossy()])
                    .output()
                    .map_err(|e| AppError::Io(e.to_string()))?;
            }
        } else {
            std::os::windows::fs::symlink_file(source, target)?;
        }
    }

    Ok(())
}

pub fn remove_link(target: &Path) -> Result<(), AppError> {
    let metadata = target
        .symlink_metadata()
        .map_err(|_| AppError::NotFound(format!("Symlink not found: {}", target.display())))?;

    if !metadata.file_type().is_symlink() {
        return Err(AppError::Conflict(format!(
            "Path is not a symlink: {}",
            target.display()
        )));
    }

    #[cfg(unix)]
    fs::remove_file(target)?;

    #[cfg(windows)]
    {
        if metadata.is_dir() {
            fs::remove_dir(target)?;
        } else {
            fs::remove_file(target)?;
        }
    }

    Ok(())
}

/// Clean up a regular directory so it can be replaced with a directory symlink.
/// Removes all symlinks inside the directory, then removes the directory itself.
/// Fails if the directory contains non-symlink files (to avoid data loss).
pub fn clean_dir_for_symlink(target: &Path) -> Result<(), AppError> {
    if !target.is_dir() {
        return Err(AppError::Conflict(format!(
            "Not a directory: {}",
            target.display()
        )));
    }

    // First pass: remove all symlinks, check for non-symlink entries
    let mut has_regular_files = false;
    if let Ok(entries) = fs::read_dir(target) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Ok(meta) = path.symlink_metadata() {
                if meta.file_type().is_symlink() {
                    fs::remove_file(&path)?;
                } else {
                    has_regular_files = true;
                }
            }
        }
    }

    if has_regular_files {
        return Err(AppError::Conflict(format!(
            "Directory contains non-symlink files, cannot replace: {}",
            target.display()
        )));
    }

    // Directory should be empty now, remove it
    fs::remove_dir(target).map_err(|e| {
        AppError::Io(format!("Failed to remove directory {}: {}", target.display(), e))
    })?;

    Ok(())
}

pub fn verify_link(symlink_path: &Path, expected_source: &Path) -> String {
    if symlink_path.symlink_metadata().is_err() {
        return "broken".to_string();
    }

    match fs::read_link(symlink_path) {
        Ok(actual) => {
            if actual == expected_source {
                if expected_source.exists() {
                    "ok".to_string()
                } else {
                    "orphaned".to_string()
                }
            } else {
                "broken".to_string()
            }
        }
        Err(_) => "broken".to_string(),
    }
}
