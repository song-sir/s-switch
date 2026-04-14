use crate::error::AppError;
use crate::models::{DownloadResult, SkillEntry};
use serde::Deserialize;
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

#[derive(Deserialize)]
struct GhContentItem {
    name: String,
    #[serde(rename = "type")]
    item_type: String,
    download_url: Option<String>,
    path: String,
    content: Option<String>,
}

const USER_AGENT: &str = "S-Switch/0.8.0";

fn gh_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| AppError::GitHub(e.to_string()))
}

pub async fn fetch_repo_skills(
    source: &str,
) -> Result<(Vec<SkillEntry>, Option<String>), AppError> {
    let parsed = parse_skill_source(source)?;
    let client = gh_client()?;
    let url = format!(
        "https://api.github.com/repos/{}/{}/contents/skills",
        parsed.owner, parsed.repo
    );

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| AppError::GitHub(format!("Network error: {}", e)))?;

    if resp.status() == 404 {
        return Err(AppError::GitHub(
            "Repository not found or has no skills/ directory.".into(),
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

    let items: Vec<GhContentItem> = resp
        .json()
        .await
        .map_err(|e| AppError::GitHub(format!("Failed to parse response: {}", e)))?;

    let mut skills = Vec::new();
    for item in &items {
        if item.item_type != "dir" {
            continue;
        }

        let skill_md_url = format!(
            "https://api.github.com/repos/{}/{}/contents/skills/{}/SKILL.md",
            parsed.owner, parsed.repo, item.name
        );
        let md_resp = client.get(&skill_md_url).send().await;
        let description = match md_resp {
            Ok(r) if r.status().is_success() => {
                let md_item: GhContentItem = r.json().await.unwrap_or(GhContentItem {
                    name: String::new(),
                    item_type: String::new(),
                    download_url: None,
                    path: String::new(),
                    content: None,
                });
                md_item
                    .content
                    .and_then(|c| decode_base64_content(&c))
                    .and_then(|text| extract_frontmatter_description(&text))
                    .unwrap_or_default()
            }
            _ => String::new(),
        };

        let pre_selected = parsed.skill.as_deref() == Some(&item.name);
        skills.push(SkillEntry {
            name: item.name.clone(),
            description,
            pre_selected,
        });
    }

    if skills.is_empty() {
        return Err(AppError::GitHub(
            "No skills found in this repository's skills/ directory.".into(),
        ));
    }

    Ok((skills, parsed.skill))
}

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

        let result = download_single_skill(
            &client,
            &parsed.owner,
            &parsed.repo,
            skill_name,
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

async fn download_single_skill(
    client: &reqwest::Client,
    owner: &str,
    repo: &str,
    skill_name: &str,
    dest_dir: &Path,
) -> Result<(), AppError> {
    let skill_dest = dest_dir.join(skill_name);

    if skill_dest.exists() {
        fs::remove_dir_all(&skill_dest)
            .map_err(|e| AppError::Io(format!("Failed to remove existing skill: {}", e)))?;
    }
    fs::create_dir_all(&skill_dest)?;

    let url = format!(
        "https://api.github.com/repos/{}/{}/contents/skills/{}",
        owner, repo, skill_name
    );
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| AppError::GitHub(format!("Network error: {}", e)))?;

    if !resp.status().is_success() {
        return Err(AppError::GitHub(format!(
            "Failed to list skill '{}': {}",
            skill_name,
            resp.status()
        )));
    }

    let items: Vec<GhContentItem> = resp
        .json()
        .await
        .map_err(|e| AppError::GitHub(format!("Parse error: {}", e)))?;

    download_directory_contents(client, owner, repo, &items, &skill_dest).await
}

fn download_directory_contents<'a>(
    client: &'a reqwest::Client,
    owner: &'a str,
    repo: &'a str,
    items: &'a [GhContentItem],
    local_dir: &'a Path,
) -> std::pin::Pin<Box<dyn std::future::Future<Output = Result<(), AppError>> + Send + 'a>> {
    Box::pin(async move {
        for item in items {
            let local_path = local_dir.join(&item.name);

            if item.item_type == "dir" {
                fs::create_dir_all(&local_path)?;
                let url = format!(
                    "https://api.github.com/repos/{}/{}/contents/{}",
                    owner, repo, item.path
                );
                let resp = client
                    .get(&url)
                    .send()
                    .await
                    .map_err(|e| AppError::GitHub(format!("Network error: {}", e)))?;
                if resp.status().is_success() {
                    let sub_items: Vec<GhContentItem> = resp
                        .json()
                        .await
                        .map_err(|e| AppError::GitHub(format!("Parse error: {}", e)))?;
                    download_directory_contents(client, owner, repo, &sub_items, &local_path)
                        .await?;
                }
            } else if item.item_type == "file" {
                if let Some(dl_url) = &item.download_url {
                    let file_resp = client
                        .get(dl_url)
                        .send()
                        .await
                        .map_err(|e| AppError::GitHub(format!("Download error: {}", e)))?;
                    let bytes = file_resp
                        .bytes()
                        .await
                        .map_err(|e| AppError::GitHub(format!("Read error: {}", e)))?;
                    fs::write(&local_path, &bytes)?;
                }
            }
        }
        Ok(())
    })
}

fn decode_base64_content(encoded: &str) -> Option<String> {
    use base64::Engine;
    let cleaned = encoded.replace('\n', "");
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(cleaned)
        .ok()?;
    String::from_utf8(bytes).ok()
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
