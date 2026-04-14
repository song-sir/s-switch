use crate::error::AppError;
use crate::models::Repo;
use git2::{BranchType, Repository, ResetType, Status};
use std::path::Path;

/// Parse repo name from URL (last path segment without .git suffix)
pub fn parse_repo_name(url: &str) -> String {
    let url = url.trim_end_matches('/');
    let name = url.rsplit('/').next().unwrap_or(url);
    let name = name.trim_end_matches(".git");
    name.to_string()
}

#[derive(Clone, serde::Serialize)]
pub struct CloneProgress {
    pub received_bytes: usize,
    pub total_bytes: usize,
}

/// Clone a repository
pub fn clone_repo<F>(url: &str, local_path: &Path, on_progress: F) -> Result<Repository, AppError>
where
    F: Fn(CloneProgress),
{
    let mut callbacks = git2::RemoteCallbacks::new();
    callbacks.credentials(|_url, _username_from_url, _allowed| {
        git2::Cred::default()
    });
    callbacks.transfer_progress(|stats| {
        on_progress(CloneProgress {
            received_bytes: stats.received_objects() * 1000 + stats.indexed_objects(),
            total_bytes: stats.total_objects() * 1000,
        });
        true
    });

    let mut fetch_opts = git2::FetchOptions::new();
    fetch_opts.remote_callbacks(callbacks);

    let mut builder = git2::build::RepoBuilder::new();
    builder.fetch_options(fetch_opts);
    builder.clone(url, local_path).map_err(|e| AppError::Git(format!("Clone failed: {}", e)))
}

/// Open an existing repository
pub fn open_repo(local_path: &Path) -> Result<Repository, AppError> {
    Repository::open(local_path).map_err(|e| AppError::Git(format!("Open failed: {}", e)))
}

/// Get current branch name
pub fn get_current_branch(repo: &Repository) -> Result<String, AppError> {
    let head = repo.head().map_err(|e| AppError::Git(format!("Get HEAD failed: {}", e)))?;
    let name = head
        .shorthand()
        .ok_or_else(|| AppError::Git("Detached HEAD state, no branch".to_string()))?;
    Ok(name.to_string())
}

/// Get all local branch names
pub fn get_branches(repo: &Repository) -> Result<Vec<String>, AppError> {
    let branches = repo
        .branches(Some(BranchType::Local))
        .map_err(|e| AppError::Git(format!("List branches failed: {}", e)))?;
    let mut names: Vec<String> = branches
        .filter_map(|b| b.ok())
        .filter_map(|(b, _)| b.name().ok().flatten().map(|s| s.to_string()))
        .collect();
    names.sort();
    Ok(names)
}

/// Check if repo has local changes. Returns (has_changes, list_of_changed_files)
pub fn get_status(repo: &Repository) -> Result<(bool, Vec<String>), AppError> {
    let statuses = repo
        .statuses(Some(git2::StatusOptions::new().include_ignored(false)))
        .map_err(|e| AppError::Git(format!("Status failed: {}", e)))?;
    let mut changed_files = Vec::new();
    for entry in statuses.iter() {
        if entry.status() != Status::CURRENT {
            if let Some(path) = entry.path() {
                changed_files.push(path.to_string());
            }
        }
    }
    Ok((!changed_files.is_empty(), changed_files))
}

/// Pull updates: fetch + reset --hard to origin/branch
pub fn pull_repo<F>(repo: &Repository, branch: &str, on_progress: F) -> Result<(), AppError>
where
    F: Fn(CloneProgress),
{
    let refspec = format!("refs/heads/{}:refs/remotes/origin/{}", branch, branch);
    let mut remote = repo
        .find_remote("origin")
        .map_err(|e| AppError::Git(format!("Find remote failed: {}", e)))?;

    let mut callbacks = git2::RemoteCallbacks::new();
    callbacks.credentials(|_url, _username_from_url, _allowed| {
        git2::Cred::default()
    });
    callbacks.transfer_progress(|stats| {
        on_progress(CloneProgress {
            received_bytes: stats.received_objects() * 1000 + stats.indexed_objects(),
            total_bytes: stats.total_objects() * 1000,
        });
        true
    });

    let mut fetch_options = git2::FetchOptions::new();
    fetch_options.remote_callbacks(callbacks);

    remote
        .fetch(&[&refspec], Some(&mut fetch_options), None)
        .map_err(|e| AppError::Git(format!("Fetch failed: {}", e)))?;

    let remote_ref = format!("origin/{}", branch);
    let oid = repo
        .revparse_single(&remote_ref)
        .map_err(|e| AppError::Git(format!("Resolve remote ref failed: {}", e)))?
        .id();
    let commit = repo
        .find_commit(oid)
        .map_err(|e| AppError::Git(format!("Find commit failed: {}", e)))?;
    repo.reset(&commit.as_object(), ResetType::Hard, None)
        .map_err(|e| AppError::Git(format!("Reset failed: {}", e)))?;

    Ok(())
}

/// Read last sync timestamp from `.s-switch-sync` marker file in the repo
pub fn read_last_sync(local_path: &Path) -> Option<String> {
    let marker = local_path.join(".s-switch-sync");
    std::fs::read_to_string(&marker).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

/// Write current time as last sync timestamp
pub fn write_last_sync(local_path: &Path) {
    let marker = local_path.join(".s-switch-sync");
    let now = chrono::Utc::now().to_rfc3339();
    let _ = std::fs::write(&marker, &now);
}

/// Switch to a branch (create local from remote if needed)
pub fn switch_branch(repo: &Repository, branch: &str) -> Result<(), AppError> {
    let branch_ref = format!("refs/heads/{}", branch);

    // If branch doesn't exist locally, create from remote tracking branch
    if repo.find_reference(&branch_ref).is_err() {
        let remote_branch = format!("refs/remotes/origin/{}", branch);
        let remote_ref = repo
            .find_reference(&remote_branch)
            .map_err(|e| AppError::Git(format!("Remote branch '{}' not found: {}", branch, e)))?;
        let commit = remote_ref
            .peel_to_commit()
            .map_err(|e| AppError::Git(format!("Peel to commit failed: {}", e)))?;
        repo.branch(branch, &commit, false)
            .map_err(|e| AppError::Git(format!("Create branch failed: {}", e)))?;
    }

    repo.set_head(&branch_ref)
        .map_err(|e| AppError::Git(format!("Set HEAD failed: {}", e)))?;
    repo.checkout_head(None)
        .map_err(|e| AppError::Git(format!("Checkout failed: {}", e)))?;
    Ok(())
}

/// Build a Repo model from an opened repository + DB id
pub fn build_repo(id: &str, name: &str, url: &str, local_path: &Path, repo_type: &str) -> Result<Repo, AppError> {
    let repo = open_repo(local_path)?;
    let branch = get_current_branch(&repo)?;
    let (has_changes, changed_files) = get_status(&repo)?;
    let last_sync = read_last_sync(local_path);
    Ok(Repo {
        id: id.to_string(),
        name: name.to_string(),
        url: url.to_string(),
        local_path: local_path.to_string_lossy().to_string(),
        branch,
        last_sync,
        has_changes,
        changed_files,
        created_at: String::new(),
        repo_type: repo_type.to_string(),
    })
}

/// Build a Repo model from a local directory path (may or may not be a git repo)
pub fn build_local_repo(id: &str, name: &str, path: &Path) -> Result<Repo, AppError> {
    let canonical = path.canonicalize().map_err(|e| AppError::Io(format!("Cannot resolve path: {}", e)))?;
    let path_str = canonical.to_string_lossy().to_string();

    if canonical.join(".git").exists() {
        // Has .git — use git2 to read status
        let repo = open_repo(&canonical)?;
        let branch = get_current_branch(&repo).unwrap_or_default();
        let (has_changes, changed_files) = get_status(&repo).unwrap_or((false, vec![]));
        Ok(Repo {
            id: id.to_string(),
            name: name.to_string(),
            url: path_str.clone(),
            local_path: path_str,
            branch,
            last_sync: None,
            has_changes,
            changed_files,
            created_at: String::new(),
            repo_type: "local".to_string(),
        })
    } else {
        // No .git — basic info only
        Ok(Repo {
            id: id.to_string(),
            name: name.to_string(),
            url: path_str.clone(),
            local_path: path_str,
            branch: String::new(),
            last_sync: None,
            has_changes: false,
            changed_files: vec![],
            created_at: String::new(),
            repo_type: "local".to_string(),
        })
    }
}
