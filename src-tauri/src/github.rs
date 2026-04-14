use crate::error::AppError;
use crate::models::{DownloadResult, SkillEntry};
use serde::Deserialize;
use std::collections::HashSet;
use std::fs;
use std::path::Path;

pub struct ParsedSource {
    pub owner: String,
    pub repo: String,
    pub skill: Option<String>,
}

pub fn parse_skill_source(source: &str) -> Result<ParsedSource, AppError> {
    let s = source.trim().trim_end_matches('/');

    if s.contains("skills.sh/") {
        let after = s
            .split("skills.sh/")
            .nth(1)
            .ok_or_else(|| AppError::GitHub("Invalid skills.sh URL".into()))?;
        let parts: Vec<&str> = after.split('/').filter(|p| !p.is_empty()).collect();
        return match parts.len() {
            2 => Ok(ParsedSource {
                owner: parts[0].into(),
                repo: parts[1].into(),
                skill: None,
            }),
            3.. => Ok(ParsedSource {
                owner: parts[0].into(),
                repo: parts[1].into(),
                skill: Some(parts[2].into()),
            }),
            _ => Err(AppError::GitHub("URL must contain owner/repo".into())),
        };
    }

    if s.contains("github.com/") {
        let after = s
            .split("github.com/")
            .nth(1)
            .ok_or_else(|| AppError::GitHub("Invalid GitHub URL".into()))?;
        let parts: Vec<&str> = after.split('/').filter(|p| !p.is_empty()).collect();
        if parts.len() >= 2 {
            return Ok(ParsedSource {
                owner: parts[0].into(),
                repo: parts[1].trim_end_matches(".git").into(),
                skill: None,
            });
        }
        return Err(AppError::GitHub(
            "GitHub URL must contain owner/repo".into(),
        ));
    }

    let parts: Vec<&str> = s.split('/').filter(|p| !p.is_empty()).collect();
    if parts.len() == 2 {
        return Ok(ParsedSource {
            owner: parts[0].into(),
            repo: parts[1].into(),
            skill: None,
        });
    }

    Err(AppError::GitHub(format!(
        "Unrecognized format '{}'. Use owner/repo or a skills.sh/GitHub URL.",
        s
    )))
}

/// GitHub Trees API response
#[derive(Deserialize)]
struct GhTreeResponse {
    tree: Vec<GhTreeItem>,
    truncated: bool,
}

#[derive(Deserialize)]
struct GhTreeItem {
    path: String,
    #[serde(rename = "type")]
    item_type: String,
}

const USER_AGENT: &str = "S-Switch/0.8.0";

fn gh_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| AppError::GitHub(e.to_string()))
}

/// Build a raw.githubusercontent.com URL (no API rate limit).
fn raw_url(owner: &str, repo: &str, branch: &str, path: &str) -> String {
    format!(
        "https://raw.githubusercontent.com/{}/{}/{}/{}",
        owner, repo, branch, path
    )
}

/// Fetch the list of skills using Trees API (1 API call) + raw URLs (no API quota).
pub async fn fetch_repo_skills(
    source: &str,
) -> Result<(Vec<SkillEntry>, Option<String>), AppError> {
    let parsed = parse_skill_source(source)?;
    let client = gh_client()?;

    // One API call: get full repo tree
    let tree_url = format!(
        "https://api.github.com/repos/{}/{}/git/trees/HEAD?recursive=1",
        parsed.owner, parsed.repo
    );
    let resp = client
        .get(&tree_url)
        .send()
        .await
        .map_err(|e| AppError::GitHub(format!("Network error: {}", e)))?;

    if resp.status() == 404 {
        return Err(AppError::GitHub(
            "Repository not found.".into(),
        ));
    }
    if resp.status() == 403 {
        return Err(AppError::GitHub(
            "GitHub API rate limit reached. Please try again later.".into(),
        ));
    }
    if !resp.status().is_success() {
        return Err(AppError::GitHub(format!(
            "GitHub API error: {}",
            resp.status()
        )));
    }

    let tree_resp: GhTreeResponse = resp
        .json()
        .await
        .map_err(|e| AppError::GitHub(format!("Failed to parse response: {}", e)))?;

    // Find skill directories: entries matching "skills/*/SKILL.md"
    let mut skill_names: Vec<String> = Vec::new();
    let mut has_skills_dir = false;
    for item in &tree_resp.tree {
        if item.path.starts_with("skills/") {
            has_skills_dir = true;
        }
        if item.item_type == "blob" && item.path.ends_with("/SKILL.md") {
            if let Some(rest) = item.path.strip_prefix("skills/") {
                // Only direct children: "skills/{name}/SKILL.md" (no deeper nesting)
                let parts: Vec<&str> = rest.split('/').collect();
                if parts.len() == 2 && parts[1] == "SKILL.md" {
                    skill_names.push(parts[0].to_string());
                }
            }
        }
    }

    if !has_skills_dir {
        return Err(AppError::GitHub(
            "No skills/ directory found in this repository.".into(),
        ));
    }
    if skill_names.is_empty() {
        return Err(AppError::GitHub(
            "No skills found in this repository's skills/ directory.".into(),
        ));
    }

    // Fetch descriptions via raw.githubusercontent.com (no API quota)
    let mut skills = Vec::new();
    for name in &skill_names {
        let md_url = raw_url(&parsed.owner, &parsed.repo, "HEAD", &format!("skills/{}/SKILL.md", name));
        let description = match client.get(&md_url).send().await {
            Ok(r) if r.status().is_success() => {
                r.text()
                    .await
                    .ok()
                    .and_then(|text| extract_frontmatter_description(&text))
                    .unwrap_or_default()
            }
            _ => String::new(),
        };
        let pre_selected = parsed.skill.as_deref() == Some(name.as_str());
        skills.push(SkillEntry {
            name: name.clone(),
            description,
            pre_selected,
        });
    }

    Ok((skills, parsed.skill))
}

/// Download selected skills using the tree (already fetched) + raw URLs.
pub async fn download_skills_from_repo<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    source: &str,
    skill_names: &[String],
    dest_dir: &Path,
) -> Vec<DownloadResult> {
    use tauri::Emitter;

    let parsed = match parse_skill_source(source) {
        Ok(p) => p,
        Err(e) => {
            return skill_names
                .iter()
                .map(|n| DownloadResult {
                    name: n.clone(),
                    success: false,
                    error: Some(e.to_string()),
                })
                .collect();
        }
    };
    let client = match gh_client() {
        Ok(c) => c,
        Err(e) => {
            return skill_names
                .iter()
                .map(|n| DownloadResult {
                    name: n.clone(),
                    success: false,
                    error: Some(e.to_string()),
                })
                .collect();
        }
    };

    // One API call: get repo tree to find all files for selected skills
    let tree_url = format!(
        "https://api.github.com/repos/{}/{}/git/trees/HEAD?recursive=1",
        parsed.owner, parsed.repo
    );
    let tree_resp = match client.get(&tree_url).send().await {
        Ok(r) if r.status().is_success() => {
            match r.json::<GhTreeResponse>().await {
                Ok(t) => t,
                Err(e) => {
                    return skill_names
                        .iter()
                        .map(|n| DownloadResult {
                            name: n.clone(),
                            success: false,
                            error: Some(format!("Failed to parse tree: {}", e)),
                        })
                        .collect();
                }
            }
        }
        Ok(r) => {
            let status = r.status();
            return skill_names
                .iter()
                .map(|n| DownloadResult {
                    name: n.clone(),
                    success: false,
                    error: Some(format!("GitHub API error: {}", status)),
                })
                .collect();
        }
        Err(e) => {
            return skill_names
                .iter()
                .map(|n| DownloadResult {
                    name: n.clone(),
                    success: false,
                    error: Some(format!("Network error: {}", e)),
                })
                .collect();
        }
    };

    // Build a set of requested skill prefixes for fast lookup
    let requested: HashSet<&str> = skill_names.iter().map(|s| s.as_str()).collect();

    // Group files by skill name
    let mut skill_files: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
    for item in &tree_resp.tree {
        if item.item_type != "blob" {
            continue;
        }
        if let Some(rest) = item.path.strip_prefix("skills/") {
            if let Some(slash_pos) = rest.find('/') {
                let skill_name = &rest[..slash_pos];
                if requested.contains(skill_name) {
                    skill_files
                        .entry(skill_name.to_string())
                        .or_default()
                        .push(item.path.clone());
                }
            }
        }
    }

    let total = skill_names.len();
    let mut results = Vec::new();

    for (i, skill_name) in skill_names.iter().enumerate() {
        let _ = app.emit(
            "skill-download-progress",
            serde_json::json!({
                "current": i,
                "total": total,
                "name": skill_name,
            }),
        );

        let result = download_single_skill_raw(
            &client,
            &parsed.owner,
            &parsed.repo,
            skill_name,
            skill_files.get(skill_name.as_str()).map(|v| v.as_slice()).unwrap_or(&[]),
            dest_dir,
        )
        .await;

        results.push(match result {
            Ok(()) => DownloadResult {
                name: skill_name.clone(),
                success: true,
                error: None,
            },
            Err(e) => DownloadResult {
                name: skill_name.clone(),
                success: false,
                error: Some(e.to_string()),
            },
        });
    }

    let _ = app.emit(
        "skill-download-progress",
        serde_json::json!({
            "current": total,
            "total": total,
            "name": "",
        }),
    );

    results
}

/// Download a single skill using raw.githubusercontent.com URLs (no API quota).
/// Cleans up the destination directory on failure to avoid ghost entries.
async fn download_single_skill_raw(
    client: &reqwest::Client,
    owner: &str,
    repo: &str,
    skill_name: &str,
    file_paths: &[String],
    dest_dir: &Path,
) -> Result<(), AppError> {
    let skill_dest = dest_dir.join(skill_name);

    if skill_dest.exists() {
        fs::remove_dir_all(&skill_dest)
            .map_err(|e| AppError::Io(format!("Failed to remove existing skill: {}", e)))?;
    }

    if file_paths.is_empty() {
        return Err(AppError::GitHub(format!(
            "No files found for skill '{}'",
            skill_name
        )));
    }

    let result = download_skill_files(client, owner, repo, skill_name, file_paths, &skill_dest).await;

    // Clean up on failure to avoid ghost directories
    if result.is_err() && skill_dest.exists() {
        let _ = fs::remove_dir_all(&skill_dest);
    }

    result
}

async fn download_skill_files(
    client: &reqwest::Client,
    owner: &str,
    repo: &str,
    skill_name: &str,
    file_paths: &[String],
    skill_dest: &Path,
) -> Result<(), AppError> {
    let prefix = format!("skills/{}/", skill_name);

    for file_path in file_paths {
        let rel = file_path.strip_prefix(&prefix).unwrap_or(file_path);
        let local_path = skill_dest.join(rel);

        if let Some(parent) = local_path.parent() {
            fs::create_dir_all(parent)?;
        }

        let url = raw_url(owner, repo, "HEAD", file_path);
        let resp = client
            .get(&url)
            .send()
            .await
            .map_err(|e| AppError::GitHub(format!("Download error: {}", e)))?;

        if !resp.status().is_success() {
            return Err(AppError::GitHub(format!(
                "Failed to download '{}': {}",
                file_path,
                resp.status()
            )));
        }

        let bytes = resp
            .bytes()
            .await
            .map_err(|e| AppError::GitHub(format!("Read error: {}", e)))?;
        fs::write(&local_path, &bytes)?;
    }

    Ok(())
}

fn extract_frontmatter_description(content: &str) -> Option<String> {
    if !content.starts_with("---") {
        return None;
    }
    let rest = &content[3..];
    let end = rest.find("---")?;
    let frontmatter = &rest[..end];

    for line in frontmatter.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("description:") {
            let desc = trimmed["description:".len()..].trim();
            let desc = desc.trim_matches('"').trim_matches('\'');
            if !desc.is_empty() {
                return Some(desc.to_string());
            }
        }
    }
    None
}
