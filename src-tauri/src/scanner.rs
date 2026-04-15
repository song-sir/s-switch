use crate::error::AppError;
use crate::models::Resource;
use crate::platform::expand_tilde;
use std::fs;
use std::path::Path;
use uuid::Uuid;

#[derive(serde::Deserialize)]
struct LocalRepoEntryInner {
    name: String,
    #[allow(dead_code)]
    path: String,
    #[allow(dead_code)]
    created_at: String,
}

pub fn scan_category_dir(repo_path: &str, category: &str, repo_id: Option<&str>) -> Result<Vec<Resource>, AppError> {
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
                        children: None,
                        mtime,
                        scanned_at: Some(now.clone()),
                        repo_id: repo_id.map(|s| s.to_string()),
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
                        children: None,
                        mtime,
                        scanned_at: Some(now.clone()),
                        repo_id: repo_id.map(|s| s.to_string()),
                    });
                }
            }
        }
        "rule" => {
            for entry in fs::read_dir(&category_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_dir() {
                    // Directory rule: scan children
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("rules/{}", name);
                    let mtime = get_dir_mtime(&path);
                    let mut children = Vec::new();

                    if let Ok(sub_entries) = fs::read_dir(&path) {
                        for sub in sub_entries.flatten() {
                            let sp = sub.path();
                            if sp.is_file() && sp.extension().map_or(false, |ext| ext == "md") {
                                let child_name = sub.file_name().to_string_lossy().to_string();
                                let child_rel = format!("rules/{}/{}", name, child_name);
                                let child_desc = extract_description(&sp);
                                children.push(Resource {
                                    id: Uuid::new_v4().to_string(),
                                    name: child_name,
                                    category: "rule".to_string(),
                                    rel_path: child_rel,
                                    description: child_desc,
                                    is_dir: false,
                                    children: None,
                                    mtime: get_mtime(&sp),
                                    scanned_at: Some(now.clone()),
                                    repo_id: repo_id.map(|s| s.to_string()),
                                });
                            }
                        }
                    }

                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "rule".to_string(),
                        rel_path,
                        description: None,
                        is_dir: true,
                        children: if children.is_empty() { None } else { Some(children) },
                        mtime,
                        scanned_at: Some(now.clone()),
                        repo_id: repo_id.map(|s| s.to_string()),
                    });
                } else if path.is_file() && path.extension().map_or(false, |ext| ext == "md") {
                    // File rule: single .md file
                    let name = entry.file_name().to_string_lossy().to_string();
                    let rel_path = format!("rules/{}", name);
                    let mtime = get_mtime(&path);
                    let description = extract_description(&path);
                    resources.push(Resource {
                        id: Uuid::new_v4().to_string(),
                        name,
                        category: "rule".to_string(),
                        rel_path,
                        description,
                        is_dir: false,
                        children: None,
                        mtime,
                        scanned_at: Some(now.clone()),
                        repo_id: repo_id.map(|s| s.to_string()),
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
                        children: None,
                        mtime,
                        scanned_at: Some(now.clone()),
                        repo_id: repo_id.map(|s| s.to_string()),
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
    let lines: Vec<&str> = frontmatter.lines().collect();
    for (i, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if trimmed.starts_with("description:") {
            let desc = trimmed["description:".len()..].trim();
            // Handle YAML multiline indicators (| or >)
            if desc == "|" || desc == ">" || desc == "|+" || desc == "|-" || desc == ">+" || desc == ">-" {
                // Collect indented continuation lines
                let mut parts = Vec::new();
                for next_line in &lines[i + 1..] {
                    if next_line.starts_with("  ") || next_line.starts_with("\t") {
                        parts.push(next_line.trim());
                    } else {
                        break;
                    }
                }
                let joined = parts.join(" ");
                if !joined.is_empty() {
                    return Some(joined);
                }
                return None;
            }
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

/// Scan all resources in a git repo directory
pub fn scan_repo_resources(repo_dir: &std::path::Path, repo_id: &str) -> Result<Vec<Resource>, AppError> {
    let mut all = Vec::new();
    for cat in &["skill", "agent", "rule", "command"] {
        let repo_path_str = repo_dir.to_string_lossy();
        let resources = scan_category_dir(&repo_path_str, cat, Some(repo_id))?;
        all.extend(resources);
    }
    Ok(all)
}

/// Scan all local + repo resources. Returns combined list.
pub fn scan_all_with_repos(base_path: &str) -> Result<Vec<Resource>, AppError> {
    let mut all = Vec::new();

    // 1. Scan local resources
    for cat in &["skill", "agent", "rule", "command"] {
        let resources = scan_category_dir(base_path, cat, None)?;
        all.extend(resources);
    }

    // 2. Scan clone repos directory
    let repos_dir = crate::platform::expand_tilde(base_path).join("repos");
    if repos_dir.exists() {
        if let Ok(entries) = std::fs::read_dir(&repos_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.join(".git").exists() {
                    let repo_name = path.file_name().unwrap().to_string_lossy().to_string();
                    let repo_id = repo_name.clone();
                    let repo_resources = scan_repo_resources(&path, &repo_id)?;
                    all.extend(repo_resources);
                }
            }
        }
    }

    // 3. Scan local repos from manifest
    let local_repos_path = repos_dir.join("local_repos.json");
    if local_repos_path.exists() {
        if let Ok(content) = std::fs::read_to_string(&local_repos_path) {
            if let Ok(entries) = serde_json::from_str::<Vec<LocalRepoEntryInner>>(&content) {
                for entry in entries {
                    let local_path = std::path::Path::new(&entry.path);
                    if local_path.exists() {
                        let repo_resources = scan_repo_resources(local_path, &entry.name)?;
                        all.extend(repo_resources);
                    }
                }
            }
        }
    }

    Ok(all)
}
