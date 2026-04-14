use tauri_plugin_sql::{Migration, MigrationKind};

pub fn get_migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "create_initial_tables",
            sql: r#"
                CREATE TABLE IF NOT EXISTS resources (
                    id         TEXT PRIMARY KEY,
                    name       TEXT NOT NULL,
                    category   TEXT NOT NULL,
                    rel_path   TEXT NOT NULL,
                    is_dir     BOOLEAN NOT NULL DEFAULT 0,
                    mtime      INTEGER,
                    scanned_at DATETIME
                );

                CREATE TABLE IF NOT EXISTS installations (
                    id           TEXT PRIMARY KEY,
                    resource_id  TEXT NOT NULL,
                    platform     TEXT NOT NULL,
                    scope        TEXT NOT NULL,
                    project_id   TEXT,
                    symlink_path TEXT NOT NULL,
                    target_path  TEXT NOT NULL,
                    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (resource_id) REFERENCES resources(id),
                    FOREIGN KEY (project_id) REFERENCES projects(id)
                );

                CREATE TABLE IF NOT EXISTS projects (
                    id         TEXT PRIMARY KEY,
                    name       TEXT NOT NULL,
                    path       TEXT NOT NULL UNIQUE,
                    pinned     BOOLEAN DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS scan_state (
                    category    TEXT PRIMARY KEY,
                    status      TEXT NOT NULL DEFAULT 'unloaded',
                    scanned_at  DATETIME
                );

                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('skill', 'unloaded');
                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('agent', 'unloaded');
                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('rule', 'unloaded');
                INSERT OR IGNORE INTO scan_state (category, status) VALUES ('command', 'unloaded');
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "add_resource_name_category_to_installations",
            sql: r#"
                ALTER TABLE installations ADD COLUMN resource_name TEXT NOT NULL DEFAULT '';
                ALTER TABLE installations ADD COLUMN category TEXT NOT NULL DEFAULT '';
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "add_description_to_projects",
            sql: "ALTER TABLE projects ADD COLUMN description TEXT;",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "add_repos_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS repos (
                    id          TEXT PRIMARY KEY,
                    name        TEXT UNIQUE NOT NULL,
                    url         TEXT NOT NULL,
                    local_path  TEXT NOT NULL,
                    branch      TEXT NOT NULL DEFAULT 'main',
                    last_sync   TEXT,
                    has_changes INTEGER DEFAULT 0,
                    created_at  TEXT
                );
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "add_repo_type",
            sql: "ALTER TABLE repos ADD COLUMN repo_type TEXT NOT NULL DEFAULT 'clone';",
            kind: MigrationKind::Up,
        },
    ]
}
