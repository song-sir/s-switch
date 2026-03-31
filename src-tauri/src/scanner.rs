use crate::error::AppError;
use crate::models::Resource;
use crate::platform::expand_tilde;
use std::fs;
use std::path::Path;
use uuid::Uuid;

pub fn scan_category_dir(repo_path: &str, category: &str) -> Result<Vec<Resource>, AppError> {
    let repo = expand_tilde(repo_path);
    let category_dir = repo.join(category_to_dirname(category));

    if !category_dir.exists() {
        return Ok(vec![]);
    }

    let mut resources = Vec::new();
    let now = chrono::Utc::now().to_rfc3339();

    match category {
        "skill" => {
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_dir() && path.join("SKILL.md").exists() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("skills/{}", name);
                    let mtime = get_mtime(&path.join("SKILL.md"));
                    let description = extract_description(&path.join("SKILL.md"));
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "skill".to_string(),
                        rel_path,
                        description,
                        is_dir: true,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        "agent" => {
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_file() && path.extension().map_or(false, |e| e == "md") {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("agents/{}", name);
                    let mtime = get_mtime(&path);
                    let description = extract_description(&path);
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "agent".to_string(),
                        rel_path,
                        description,
                        is_dir: false,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        "rule" => {
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_dir() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("rules/{}", name);
                    let mtime = get_dir_mtime(&path);
                    // Try to find a .md file in the rule directory for description
                    let description = fs::read_dir(&path).ok().and_then(|entries| {
                        for e in entries.flatten() {
                            let p = e.path();
                            if p.is_file() && p.extension().map_or(false, |ext| ext == "md") {
                                if let Some(desc) = extract_description(&p) {
                                    return Some(desc);
                                }
                            }
                        }
                        None
                    });
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "rule".to_string(),
                        rel_path,
                        description,
                        is_dir: true,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        "command" => {
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_file() && path.extension().map_or(false, |e| e == "md") {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("commands/{}", name);
                    let mtime = get_mtime(&path);
                    let description = extract_description(&path);
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "command".to_string(),
                        rel_path,
                        description,
                        is_dir: false,
                        mtime,
                        scanned_at: Some(now.clone()),
                    });
                }
            }
        }
        _ => return Err(AppError::Config(format!("Unknown category: {}", category))),
    }

    Ok(resources)
}

fn category_to_dirname(category: &str) -> &str {
    match category {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "command" => "commands",
        _ => category,
    }
}

fn extract_description(path: &Path) -> Option<String> {
    let content = fs::read_to_string(path).ok()?;
    if !content.starts_with("---") {
        return None;
    }
    let rest = &content[3..];
    let end = rest.find("---")?;
    let frontmatter = &rest[..end];
    for line in frontmatter.lines() {
        let line = line.trim();
        if line.starts_with("description:") {
            let desc = line["description:".len()..].trim();
            let desc = desc.trim_matches('"').trim_matches('\'');
            if !desc.is_empty() {
                return Some(desc.to_string());
            }
        }
    }
    None
}

fn get_mtime(path: &Path) -> Option<i64> {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
}

fn get_dir_mtime(path: &Path) -> Option<i64> {
    let mut max_mtime: Option<i64> = None;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            if let Some(mtime) = get_mtime(&entry.path()) {
                max_mtime = Some(max_mtime.map_or(mtime, |m: i64| m.max(mtime)));
            }
        }
    }
    max_mtime
}
