use serde::Serialize;

#[derive(Debug, Serialize, Clone)]
pub enum AppError {
    NotFound(String),
    Conflict(String),
    Config(String),
    Permission(String),
    Import(String),
    Io(String),
    Db(String),
    Git(String),
    GitHub(String),
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AppError::NotFound(msg) => write!(f, "Not found: {}", msg),
            AppError::Conflict(msg) => write!(f, "Conflict: {}", msg),
            AppError::Config(msg) => write!(f, "Config error: {}", msg),
            AppError::Permission(msg) => write!(f, "Permission denied: {}", msg),
            AppError::Import(msg) => write!(f, "Import error: {}", msg),
            AppError::Io(msg) => write!(f, "IO error: {}", msg),
            AppError::Db(msg) => write!(f, "Database error: {}", msg),
            AppError::Git(msg) => write!(f, "Git error: {}", msg),
            AppError::GitHub(msg) => write!(f, "GitHub error: {}", msg),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::Config(e.to_string())
    }
}
